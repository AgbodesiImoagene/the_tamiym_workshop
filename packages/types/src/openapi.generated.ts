/**
 * AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
 *
 * This file is generated from docs/openapi/openapi.json.
 * Run `pnpm openapi:generate` to regenerate.
 *
 * Source: docs/openapi/openapi.json
 */
export interface paths {
    "/v1/admin/admin-invitations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List pending admin invitations
         * @description Unexpired invitations only, newest first. No tokens.
         */
        get: operations["AdminInvitationsController_list"];
        put?: never;
        /**
         * Invite a new admin by email
         * @description Emails a single-use link (valid 3 days) to an address that has no account. Inviting an address that already has a pending invitation replaces it: the older link stops working at once (resend). Limits: 10 invitations per hour per admin, one invitation per address per minute, 20 pending in total. The token is never returned.
         */
        post: operations["AdminInvitationsController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/admin-invitations/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List admin invitations, one page at a time
         * @description The Invitations tab of the Admin team page: pending and expired invitations, newest first (ties broken by id). Searchable by email or name; `status=PENDING` or `EXPIRED` narrows it. An expired invitation can be re-sent with `POST /admin/admin-invitations` for the same address. No tokens.
         */
        get: operations["AdminInvitationsController_listPage"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/admin-invitations/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Revoke a pending admin invitation
         * @description Deletes the invitation. Its link stops working at once.
         */
        delete: operations["AdminInvitationsController_revoke"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/admins/{id}/role": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Change an admin's role
         * @description You must hold every permission of the new role and of the admin's current role. Refused when it would leave nobody holding `roles.manage`.
         */
        put: operations["AdminRolesController_assign"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/analytics/campaigns/{campaignId}/snapshot": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Campaign fundraising snapshot (admin)
         * @description Goal, gross currentAmount cache, ledger eligible balance, paid orders, last payout + meta.
         */
        get: operations["AnalyticsController_getCampaignSnapshot"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/analytics/drilldowns/orders": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Drill-down: orders matching analytics filters (admin) */
        get: operations["AnalyticsController_drilldownOrders"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/analytics/drilldowns/payouts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Drill-down: succeeded payouts (admin) */
        get: operations["AnalyticsController_drilldownPayouts"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/analytics/drilldowns/reconciliation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Drill-down: open/acknowledged reconciliation findings (admin)
         * @description Masked TTW-015 findings for KPI discrepancy investigation.
         */
        get: operations["AnalyticsController_drilldownReconciliation"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/analytics/drilldowns/refunds": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Drill-down: succeeded refunds (admin) */
        get: operations["AnalyticsController_drilldownRefunds"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/analytics/drilldowns/settlements": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Drill-down: succeeded payment settlements (admin) */
        get: operations["AnalyticsController_drilldownSettlements"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/analytics/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Export CSV (admin)
         * @description entity=orders|campaigns required vocabulary; unknown entities rejected. Same filters as overview. Max 10_000 rows. Audited.
         */
        get: operations["AnalyticsController_exportCsv"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/analytics/money-metrics": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Money-truth metrics (admin)
         * @description Payout pipeline, gross cache vs ledger-eligible, paid-out value. Includes TTW-036 meta. Optional campaign/date filters apply to gross/paid-out/ledger slices.
         */
        get: operations["AnalyticsController_getMoneyMetrics"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/analytics/overview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get analytics overview (admin)
         * @description Versioned KPI overview (analytics-kpi/v1-interim-2026-08-21). Filters: Lagos date window, campaign, product, order/payment status, channel, currency. Returns catalogue metrics + meta (definitionVersion, cutoff, freshness).
         */
        get: operations["AnalyticsController_getOverview"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/analytics/payouts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get payout overview metrics (admin)
         * @description Subset of money-metrics (backward compatible). Prefer GET money-metrics for full snapshot.
         */
        get: operations["AnalyticsController_getPayoutOverview"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/audit-logs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Read the admin activity journal
         * @description Newest first, keyset pagination (`cursor`, `limit` 1 to 100, default 25). Only events of the readable families are returned (see `family`); sign-ins, privacy and technical events are not. Secrets are masked; IP address and device are never returned.
         */
        get: operations["AdminAuditLogsController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/bulk-pricing": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List bulk pricing tiers, one page at a time (filter by productId) */
        get: operations["AdminBulkPricingController_findAll"];
        put?: never;
        /** Create bulk pricing tier (validates no overlap) */
        post: operations["AdminBulkPricingController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/bulk-pricing/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete bulk pricing tier */
        delete: operations["AdminBulkPricingController_remove"];
        options?: never;
        head?: never;
        /** Update bulk pricing tier (re-validates no overlap) */
        patch: operations["AdminBulkPricingController_update"];
        trace?: never;
    };
    "/v1/admin/campaigns": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List campaigns, one page at a time (admin) */
        get: operations["AdminCampaignsController_findAll"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/campaigns/options": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Campaign id, title and status for dropdowns (not paged, capped) */
        get: operations["AdminCampaignsController_options"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/campaigns/queue-counts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Sizes of the review, blocked and live queues */
        get: operations["AdminCampaignsController_queueCounts"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/campaigns/{campaignId}/payouts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Initiate payout for a campaign (admin) */
        post: operations["AdminPayoutsController_initiatePayout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/campaigns/{campaignId}/payouts/manual-adjustment": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Request off-ledger manual adjustment (requires second admin approval) */
        post: operations["AdminPayoutsController_requestManualAdjustment"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/campaigns/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get full campaign detail for admin review */
        get: operations["AdminCampaignsController_findOne"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/campaigns/{id}/activate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Activate campaign after review (REVIEW → ACTIVE)
         * @description Requires TTW-034 activate readiness (approved designs, active products, sellable variants, future end date, valid priced offers). Stamps approvedRevision from draftRevision. Future startDate yields ACTIVE scheduled (not yet public until start).
         */
        post: operations["AdminCampaignsController_activate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/campaigns/{id}/extend": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Extend a campaign with a later end date
         * @description ACTIVE or ENDED campaigns only. The new end date must be in the future and later than the current one. An ENDED campaign goes back to ACTIVE when it passes the same readiness checks as a resume.
         */
        post: operations["AdminCampaignsController_extend"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/campaigns/{id}/payout-policy": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Set or clear campaign payout mode override (admin only)
         * @description Organizers cannot change payout mode. Send payoutModeOverride: null to use site default only.
         */
        patch: operations["AdminCampaignsController_updatePayoutPolicy"];
        trace?: never;
    };
    "/v1/admin/campaigns/{id}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Reject campaign after review (REVIEW → DRAFT)
         * @description Returns the campaign to DRAFT with a rejection reason shown to the organiser.
         */
        post: operations["AdminCampaignsController_reject"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/campaigns/{id}/resume": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Resume paused campaign (PAUSED → ACTIVE)
         * @description Requires approvedRevision === draftRevision and zero activate-equivalent readiness blockers. Notifies the organiser.
         */
        post: operations["AdminCampaignsController_resume"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/campaigns/{id}/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Update campaign status (admin)
         * @description For DISABLED, PAUSED, or ENDED transitions only. Use /activate and /reject for the review flow.
         */
        patch: operations["AdminCampaignsController_updateStatus"];
        trace?: never;
    };
    "/v1/admin/categories": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List categories, one page at a time (admin) */
        get: operations["AdminCategoriesController_findAll"];
        put?: never;
        /** Create category (admin) */
        post: operations["AdminCategoriesController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/categories/options": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Every category for dropdowns (not paged, capped at 500) */
        get: operations["AdminCategoriesController_options"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/categories/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete category (admin) */
        delete: operations["AdminCategoriesController_remove"];
        options?: never;
        head?: never;
        /** Update category (admin) */
        patch: operations["AdminCategoriesController_update"];
        trace?: never;
    };
    "/v1/admin/designs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List designs by moderation status, one page at a time (admin) */
        get: operations["AdminDesignsController_findAll"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/designs/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get design detail (admin) */
        get: operations["AdminDesignsController_findOne"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/designs/{id}/moderation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update design moderation status (admin) */
        patch: operations["AdminDesignsController_updateModeration"];
        trace?: never;
    };
    "/v1/admin/discounts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List all discounts (admin) */
        get: operations["AdminDiscountsController_findAll"];
        put?: never;
        /** Create discount (enforces one active per subject, fixed/percentage mutual exclusion) */
        post: operations["AdminDiscountsController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/discounts/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List discounts (admin), one page at a time */
        get: operations["AdminDiscountsController_findPage"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/discounts/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get discount by id */
        get: operations["AdminDiscountsController_findOne"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update discount (re-validates active rules) */
        patch: operations["AdminDiscountsController_update"];
        trace?: never;
    };
    "/v1/admin/geo/states": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List geo states (e.g. Nigeria) */
        get: operations["AdminShippingController_listStates"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/geo/states/{code}/lgas": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List LGAs for a state */
        get: operations["AdminShippingController_listLgas"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/inventory/variant/{variantId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update variant inventory (admin) */
        patch: operations["AdminInventoryController_updateVariant"];
        trace?: never;
    };
    "/v1/admin/me/permissions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Permissions of the signed-in admin
         * @description Read from the database on each call. Used by the admin app to hide what the admin cannot do; the API enforces it regardless.
         */
        get: operations["AdminRolesController_myPermissions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/media": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List media assets by moderation status (admin) */
        get: operations["AdminMediaController_findAll"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/media/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get media asset detail (admin) */
        get: operations["AdminMediaController_findOne"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/media/{id}/moderation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update media asset moderation status (admin) */
        patch: operations["AdminMediaController_updateModeration"];
        trace?: never;
    };
    "/v1/admin/moderation/appeals": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List moderation appeals (admin) */
        get: operations["AdminModerationAppealsController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/moderation/appeals/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get appeal detail: owner, moderated item, decision history and internal evidence */
        get: operations["AdminModerationAppealsController_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/moderation/appeals/{id}/resolve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Resolve a PENDING appeal (UPHELD or OVERTURNED) */
        post: operations["AdminModerationAppealsController_resolve"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/notification-dead-letters": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List failed notification dead letters (redacted) */
        get: operations["AdminNotificationDeadLettersController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/notification-dead-letters/replay/bulk": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Replay up to 25 dead letters with one reason */
        post: operations["AdminNotificationDeadLettersController_bulkReplay"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/notification-dead-letters/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Dead-letter detail with attempt history */
        get: operations["AdminNotificationDeadLettersController_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/notification-dead-letters/{id}/acknowledge": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Acknowledge a dead letter */
        post: operations["AdminNotificationDeadLettersController_acknowledge"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/notification-dead-letters/{id}/replay": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Replay a failed notification as a new generation */
        post: operations["AdminNotificationDeadLettersController_replay"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/notification-routes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List configured notification routes */
        get: operations["AdminNotificationRoutesController_findAll"];
        put?: never;
        /** Create a notification route */
        post: operations["AdminNotificationRoutesController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/notification-routes/events": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List admin notification event keys and descriptions */
        get: operations["AdminNotificationRoutesController_eventCatalog"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/notification-routes/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get one route by id */
        get: operations["AdminNotificationRoutesController_findOne"];
        put?: never;
        post?: never;
        /** Delete a notification route */
        delete: operations["AdminNotificationRoutesController_remove"];
        options?: never;
        head?: never;
        /** Update a notification route */
        patch: operations["AdminNotificationRoutesController_update"];
        trace?: never;
    };
    "/v1/admin/notifications/email/broadcast": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Queue a custom HTML email to a verified-user segment
         * @description Creates one notification_outbox row per recipient and enqueues mail delivery. Use dryRun first. Subject to hourly rate limit.
         */
        post: operations["AdminNotificationsController_broadcastEmail"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/orders": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List all orders (admin) */
        get: operations["AdminOrdersController_findAll"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/orders/items/{itemId}/print-files/{viewKey}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Print file of one face of an order item (PNG): the design only, cropped to the print area, as frozen when the order was placed (TTW-384) */
        get: operations["AdminOrdersController_printFile"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/orders/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get order by ID (admin) */
        get: operations["AdminOrdersController_findOne"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update order status (admin) */
        patch: operations["AdminOrdersController_updateStatus"];
        trace?: never;
    };
    "/v1/admin/orders/{id}/invoice": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Download the VAT invoice of any paid order (admin)
         * @description TTW-108. Same file the customer gets. Issues the invoice when none exists yet.
         */
        get: operations["AdminOrderInvoiceController_download"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/orders/{id}/refund": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Initiate a provider refund (admin). Settles only after Paystack confirmation. */
        post: operations["AdminOrdersController_refund"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/orders/{orderId}/shipments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List shipments for an order (admin) */
        get: operations["AdminShipmentsController_listForOrder"];
        put?: never;
        /** Create the active outbound shipment for an order (READY). Derives FULFILLED from PROCESSING. */
        post: operations["AdminShipmentsController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/organiser/applications": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List organiser applications (admin queue) */
        get: operations["AdminOrganizerApplicationsController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/organiser/applications/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get organiser application detail (includes internal notes) */
        get: operations["AdminOrganizerApplicationsController_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/organiser/applications/{id}/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Approve a PENDING organiser application */
        post: operations["AdminOrganizerApplicationsController_approve"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/organiser/applications/{id}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Reject a PENDING organiser application */
        post: operations["AdminOrganizerApplicationsController_reject"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/payout-profiles/{id}/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Set payout profile lifecycle status (TTW-042 interim verify/suspend) */
        patch: operations["AdminPayoutProfilesController_setStatus"];
        trace?: never;
    };
    "/v1/admin/payout-runs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List payout runs, one page at a time */
        get: operations["AdminPayoutRunsController_list"];
        put?: never;
        /** Create a payout run (DRAFT) from eligible balances */
        post: operations["AdminPayoutRunsController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/payout-runs/payouts/{payoutId}/retry": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Retry a failed payout in a run (creates a new payout row; TTW-011) */
        post: operations["AdminPayoutRunsController_retryPayout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/payout-runs/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Preview eligible campaigns and totals for a payout run */
        get: operations["AdminPayoutRunsController_preview"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/payout-runs/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One payout run with its payouts */
        get: operations["AdminPayoutRunsController_findOne"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/payout-runs/{id}/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Approve a payout run (DRAFT -> APPROVED) */
        post: operations["AdminPayoutRunsController_approve"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/payout-runs/{id}/execute": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Execute an approved payout run (call Paystack for each payout) */
        post: operations["AdminPayoutRunsController_execute"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/payouts/{id}/approve-manual": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Approve and execute manual adjustment (second admin; requester cannot approve) */
        post: operations["AdminManualPayoutsController_approveManualAdjustment"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/products": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List products, one page at a time (admin, any status) */
        get: operations["AdminProductsController_findAll"];
        put?: never;
        /** Create product (admin) */
        post: operations["AdminProductsController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/products/options": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Product id, name, slug and status for dropdowns (not paged, capped) */
        get: operations["AdminProductsController_options"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/products/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get full product detail (admin) */
        get: operations["AdminProductsController_findOne"];
        put?: never;
        post?: never;
        /** Delete product (admin) */
        delete: operations["AdminProductsController_remove"];
        options?: never;
        head?: never;
        /** Update product (admin) */
        patch: operations["AdminProductsController_update"];
        trace?: never;
    };
    "/v1/admin/products/{productId}/image-roles/{roleId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete image role (admin) */
        delete: operations["AdminProductsController_deleteImageRole"];
        options?: never;
        head?: never;
        /** Update image role (admin) */
        patch: operations["AdminProductsController_updateImageRole"];
        trace?: never;
    };
    "/v1/admin/products/{productId}/images": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create product image from URL (admin, async) */
        post: operations["AdminProductsController_createImage"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/products/{productId}/images/upload": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Upload product image (admin, async) */
        post: operations["AdminProductsController_uploadImage"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/products/{productId}/images/{imageId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete product image (admin) */
        delete: operations["AdminProductsController_deleteImage"];
        options?: never;
        head?: never;
        /** Update product image (admin) */
        patch: operations["AdminProductsController_updateImage"];
        trace?: never;
    };
    "/v1/admin/products/{productId}/images/{imageId}/roles": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Assign image role (admin) */
        post: operations["AdminProductsController_createImageRole"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/products/{productId}/options": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List product options (admin)
         * @description Returns the same payload as GET /admin/products/:id (admin detail), including options for any product status.
         */
        get: operations["AdminProductsController_listOptions"];
        put?: never;
        /** Create product option (admin) */
        post: operations["AdminProductsController_createOption"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/products/{productId}/options/{optionId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete product option (admin) */
        delete: operations["AdminProductsController_deleteOption"];
        options?: never;
        head?: never;
        /** Update product option (admin) */
        patch: operations["AdminProductsController_updateOption"];
        trace?: never;
    };
    "/v1/admin/products/{productId}/options/{optionId}/values": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create option value (admin) */
        post: operations["AdminProductsController_createOptionValue"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/products/{productId}/options/{optionId}/values/{valueId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete option value (admin) */
        delete: operations["AdminProductsController_deleteOptionValue"];
        options?: never;
        head?: never;
        /** Update option value (admin) */
        patch: operations["AdminProductsController_updateOptionValue"];
        trace?: never;
    };
    "/v1/admin/products/{productId}/options/{optionId}/values/{valueId}/upcharges/{currency}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Set the size (option value) upcharge for a currency (admin)
         * @description Creates or replaces the upcharge. Safe to repeat. Applies to new quotes and orders only: existing orders keep their price.
         */
        put: operations["AdminProductsController_setOptionValueUpcharge"];
        post?: never;
        /**
         * Remove the size (option value) upcharge for a currency (admin)
         * @description Succeeds when there is nothing to remove.
         */
        delete: operations["AdminProductsController_deleteOptionValueUpcharge"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/products/{productId}/prices": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Upsert product price (admin) */
        post: operations["AdminProductsController_upsertProductPrice"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/products/{productId}/prices/{priceId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete product price (admin) */
        delete: operations["AdminProductsController_deleteProductPrice"];
        options?: never;
        head?: never;
        /** Update product price (admin) */
        patch: operations["AdminProductsController_updateProductPrice"];
        trace?: never;
    };
    "/v1/admin/products/{productId}/surcharges": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List size upcharges and print-side surcharges (admin) */
        get: operations["AdminProductsController_listSurcharges"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/products/{productId}/variants": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List variants for product (admin) */
        get: operations["AdminProductsController_listVariants"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/products/{productId}/variants/enable": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Enable several variants at once (admin)
         * @description For the variants a regeneration just created unavailable. Revalidates every id server-side. Without acknowledgeUnpriced, variants with no own price or no tracked stock are not enabled: 409 VARIANTS_NOT_READY, nothing written.
         */
        post: operations["AdminProductsController_enableVariants"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/products/{productId}/variants/{variantId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete variant (admin) */
        delete: operations["AdminProductsController_removeVariant"];
        options?: never;
        head?: never;
        /** Update variant (admin) */
        patch: operations["AdminProductsController_updateVariant"];
        trace?: never;
    };
    "/v1/admin/products/{productId}/variants/{variantId}/prices": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Upsert variant price (admin) */
        post: operations["AdminProductsController_upsertVariantPrice"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/products/{productId}/variants/{variantId}/prices/{priceId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete variant price (admin) */
        delete: operations["AdminProductsController_deleteVariantPrice"];
        options?: never;
        head?: never;
        /** Update variant price (admin) */
        patch: operations["AdminProductsController_updateVariantPrice"];
        trace?: never;
    };
    "/v1/admin/products/{productId}/views": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create product view (admin) */
        post: operations["AdminProductsController_createView"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/products/{productId}/views/{viewId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete product view (admin) */
        delete: operations["AdminProductsController_deleteView"];
        options?: never;
        head?: never;
        /** Update product view (admin) */
        patch: operations["AdminProductsController_updateView"];
        trace?: never;
    };
    "/v1/admin/products/{productId}/views/{viewId}/effects": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create template effect (admin) */
        post: operations["AdminProductsController_createEffect"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/products/{productId}/views/{viewId}/effects/{effectId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete template effect (admin) */
        delete: operations["AdminProductsController_deleteEffect"];
        options?: never;
        head?: never;
        /** Update template effect (admin) */
        patch: operations["AdminProductsController_updateEffect"];
        trace?: never;
    };
    "/v1/admin/products/{productId}/views/{viewId}/layers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create template layer (admin) */
        post: operations["AdminProductsController_createLayer"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/products/{productId}/views/{viewId}/layers/{layerId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete template layer (admin) */
        delete: operations["AdminProductsController_deleteLayer"];
        options?: never;
        head?: never;
        /** Update template layer (admin) */
        patch: operations["AdminProductsController_updateLayer"];
        trace?: never;
    };
    "/v1/admin/products/{productId}/views/{viewId}/print-area": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Upsert print area (admin) */
        post: operations["AdminProductsController_upsertPrintArea"];
        delete?: never;
        options?: never;
        head?: never;
        /** Update print area (admin) */
        patch: operations["AdminProductsController_updatePrintArea"];
        trace?: never;
    };
    "/v1/admin/products/{productId}/views/{viewId}/surcharges/{currency}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Set the print-side surcharge of a view for a currency (admin)
         * @description Creates or replaces the product-level surcharge (all variants). Safe to repeat. The first view of a design is free; the surcharge applies to the other views. Applies to new quotes and orders only.
         */
        put: operations["AdminProductsController_setViewSurcharge"];
        post?: never;
        /**
         * Remove the print-side surcharge of a view for a currency (admin)
         * @description Removes the product-level surcharge only. Succeeds when there is nothing to remove.
         */
        delete: operations["AdminProductsController_deleteViewSurcharge"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/reconciliation/findings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List reconciliation findings (masked) */
        get: operations["AdminReconciliationController_listFindings"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/reconciliation/findings/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** CSV export of findings (formula-injection safe) */
        get: operations["AdminReconciliationController_exportFindings"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/reconciliation/findings/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Finding detail with masked evidence */
        get: operations["AdminReconciliationController_getFinding"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/reconciliation/findings/{id}/acknowledge": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Acknowledge a finding (single admin) */
        post: operations["AdminReconciliationController_acknowledge"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/reconciliation/findings/{id}/repair-request": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Request a two-person repair for a finding */
        post: operations["AdminReconciliationController_requestRepair"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/reconciliation/repairs/{id}/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Second admin approves and applies a repair (≠ requester) */
        post: operations["AdminReconciliationController_approveRepair"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/reconciliation/runs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List reconciliation runs (TTW-015) */
        get: operations["AdminReconciliationController_listRuns"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/reconciliation/runs/internal": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Trigger an internal reconciliation run now */
        post: operations["AdminReconciliationController_triggerInternal"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/reconciliation/runs/provider": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Trigger a provider reconciliation run now */
        post: operations["AdminReconciliationController_triggerProvider"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/reconciliation/runs/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get reconciliation run detail */
        get: operations["AdminReconciliationController_getRun"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/refunds": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List the refunds of all orders (admin)
         * @description Newest first. Every status is listed, not only the settled ones; status=open returns the refunds still in flight. Read-only: a refund is started from the order (POST /admin/orders/:id/refund).
         */
        get: operations["AdminRefundsController_findAll"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/refunds/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get one refund with its order, payment and the other refunds (admin)
         * @description Read-only. The reason is split into reasonCode and note. providerRef is null until Paystack has answered. Never returns idempotency keys, transaction references or provider payloads.
         */
        get: operations["AdminRefundsController_findOne"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/roles": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List admin roles, one page at a time */
        get: operations["AdminRolesController_listPage"];
        put?: never;
        /**
         * Create an admin role
         * @description You can only grant permissions you hold yourself.
         */
        post: operations["AdminRolesController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/roles/options": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Every admin role with its permissions (not paged)
         * @description The team screens need every role to decide who may give or change which role.
         */
        get: operations["AdminRolesController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/roles/permissions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List every permission code and its meaning */
        get: operations["AdminRolesController_permissionCatalogue"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/roles/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Delete a custom admin role
         * @description Refused while an admin or a pending invitation uses it.
         */
        delete: operations["AdminRolesController_remove"];
        options?: never;
        head?: never;
        /**
         * Edit a custom admin role
         * @description System roles are read-only. You must hold every permission the role currently carries. Refused when it would leave nobody holding `roles.manage`. Takes effect on the next request of every admin holding the role.
         */
        patch: operations["AdminRolesController_update"];
        trace?: never;
    };
    "/v1/admin/shipments/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get shipment detail including private notes */
        get: operations["AdminShipmentsController_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Append a shipment status event (dispatch / progress / deliver / exception / cancel) */
        patch: operations["AdminShipmentsController_update"];
        trace?: never;
    };
    "/v1/admin/shipping-rates/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete shipping rate */
        delete: operations["AdminShippingController_deleteRate"];
        options?: never;
        head?: never;
        /** Update shipping rate */
        patch: operations["AdminShippingController_updateRate"];
        trace?: never;
    };
    "/v1/admin/shipping-rules/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete generic shipping rule */
        delete: operations["AdminShippingController_deleteRule"];
        options?: never;
        head?: never;
        /** Update generic shipping rule */
        patch: operations["AdminShippingController_updateRule"];
        trace?: never;
    };
    "/v1/admin/shipping-zones": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List shipping zones */
        get: operations["AdminShippingController_listZones"];
        put?: never;
        /** Create shipping zone */
        post: operations["AdminShippingController_createZone"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/shipping-zones/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List shipping zones, one page at a time */
        get: operations["AdminShippingController_listZonesPage"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/shipping-zones/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get shipping zone by ID */
        get: operations["AdminShippingController_getZone"];
        put?: never;
        post?: never;
        /** Delete shipping zone */
        delete: operations["AdminShippingController_deleteZone"];
        options?: never;
        head?: never;
        /** Update shipping zone */
        patch: operations["AdminShippingController_updateZone"];
        trace?: never;
    };
    "/v1/admin/shipping-zones/{zoneId}/areas": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List areas for a zone */
        get: operations["AdminShippingController_listAreas"];
        put?: never;
        /** Add area to zone */
        post: operations["AdminShippingController_createArea"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/shipping-zones/{zoneId}/areas/{areaId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Remove an area (state or LGA) from a zone */
        delete: operations["AdminShippingController_deleteArea"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/shipping-zones/{zoneId}/rates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List rates for a zone */
        get: operations["AdminShippingController_listRates"];
        put?: never;
        /** Add rate to zone */
        post: operations["AdminShippingController_createRate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/shipping-zones/{zoneId}/rules": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List generic shipping rules for a zone */
        get: operations["AdminShippingController_listRules"];
        put?: never;
        /** Add generic shipping rule to zone */
        post: operations["AdminShippingController_createRule"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/site-settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get site settings */
        get: operations["AdminSiteSettingsController_findOne"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update site settings */
        patch: operations["AdminSiteSettingsController_update"];
        trace?: never;
    };
    "/v1/admin/users": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Search users (admin) */
        get: operations["AdminUsersController_search"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/admins": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List admin accounts, one page at a time (admin)
         * @description The Admin team page. Only ADMIN accounts that are not deleted, newest first (ties broken by id). Searchable by email or name; filterable by ACTIVE or SUSPENDED.
         */
        get: operations["AdminUsersController_listAdmins"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/admins/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Delete an admin account (admin)
         * @description TTW-320: removing an admin deletes their account. The row stays as an anonymised tombstone (audit rows keep working), the email address is freed so the person can be invited again, every session is revoked and every credential removed. Never deletes a customer or an organiser.
         */
        delete: operations["AdminUsersController_deleteAdmin"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/deleted": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Deleted accounts that are not erased yet (admin)
         * @description The closest to erasure first.
         */
        get: operations["AdminUserDeletionController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/page": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List customers and organisers, one page at a time (admin) */
        get: operations["AdminUsersController_listPage"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One customer or organiser account (admin)
         * @description TTW-339: profile, record counts, latest organizer application and postal addresses. Never returns a password hash, token, storage key or bank data.
         */
        get: operations["AdminUsersController_details"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/{id}/delete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Delete a customer or organiser account (admin)
         * @description TTW-342: blocks sign-in and revokes every session. The data is kept and the account can be restored for 90 days; a scheduled task then anonymises it and erases the files no order or sold campaign needs.
         */
        post: operations["AdminUserDeletionController_remove"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/{id}/mfa/reset": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Reset ADMIN MFA (clears TOTP + recovery codes and revokes sessions) */
        post: operations["AdminUsersController_resetMfa"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/{id}/reinstate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Lift a suspension (admin)
         * @description TTW-111: the account can sign in again. Only the listed campaigns and orders restart; campaigns go through the usual resume checks and need `campaigns.review`.
         */
        post: operations["AdminUserSuspensionController_reinstate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/{id}/release": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Restart what an earlier suspension left frozen (admin) */
        post: operations["AdminUserSuspensionController_release"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/{id}/restore": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Restore a deleted account (admin)
         * @description TTW-342: gives back the status the account had. Sessions stay revoked: the person signs in again.
         */
        post: operations["AdminUserDeletionController_restore"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/{id}/role": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Change a user role (admin) */
        patch: operations["AdminUsersController_updateRole"];
        trace?: never;
    };
    "/v1/admin/users/{id}/suspend": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Suspend a customer or organiser (admin)
         * @description TTW-111: revokes every session, pauses active campaigns, cancels payout run lines that were not sent, blocks approval of manual adjustments and, with FREEZE, holds paid unshipped orders. A transfer already with Paystack is not recalled.
         */
        post: operations["AdminUserSuspensionController_suspend"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/{id}/suspension": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Open business and suspension state of an account (admin)
         * @description TTW-111: what a suspension would freeze, and what an earlier one froze and has not been restarted.
         */
        get: operations["AdminUserSuspensionController_overview"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/admin/accept-invitation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Accept an admin invitation and set a password
         * @description Consumes the single-use token from the invitation link and creates the admin account (email already verified). No session is issued: sign in at /auth/admin/login next, which starts TOTP enrolment. Every unusable link (unknown, expired, used, revoked, replaced, or address taken) gets the same 400.
         */
        post: operations["AuthController_acceptAdminInvitation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/admin/change-email": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read the pending sign-in email change */
        get: operations["AuthController_getAdminEmailChange"];
        put?: never;
        /**
         * Ask to change the signed-in admin sign-in email
         * @description Checks the current password and a fresh authenticator code, stores a pending change and emails a single-use link (1 hour) to the NEW address. The old address is warned. The answer is the same whether or not the new address already has an account.
         */
        post: operations["AuthController_requestAdminEmailChange"];
        /** Cancel the pending sign-in email change */
        delete: operations["AuthController_cancelAdminEmailChange"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/admin/change-email/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Confirm a new admin sign-in email
         * @description Consumes the single-use token and changes the sign-in email. Every session of the account is ended. Every unusable link (unknown, expired, used, cancelled, replaced, or address taken) gets the same 400.
         */
        post: operations["AuthController_confirmAdminEmailChange"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/admin/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Admin password login — returns MFA enrollment/challenge token (no session) */
        post: operations["AuthController_adminLogin"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/admin/mfa/challenge": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Complete admin MFA challenge with TOTP and issue session cookies */
        post: operations["AuthController_adminMfaChallenge"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/admin/mfa/enroll/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Confirm admin MFA enrollment with TOTP and issue session cookies */
        post: operations["AuthController_adminMfaEnrollConfirm"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/admin/mfa/enroll/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Start admin MFA enrollment (otpauth URI + recovery codes once) */
        post: operations["AuthController_adminMfaEnrollStart"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/admin/mfa/recover": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Complete admin MFA with a single-use recovery code and issue session cookies */
        post: operations["AuthController_adminMfaRecover"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/change-password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Change password */
        post: operations["AuthController_changePassword"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/csrf": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get the session CSRF token
         * @description Safe method, so it is not CSRF-checked. Needs a surface session cookie (access or refresh, even an expired access token) and an allowlisted Origin of the same surface, like refresh. Returns only the existing CSRF cookie value (minted and set only if the session has none). Never cacheable. Rate limited per session cookie and per IP.
         */
        get: operations["AuthController_getCsrfToken"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/forgot-password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Request password reset email */
        post: operations["AuthController_forgotPassword"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/google": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Start Google OAuth (redirect to Google) */
        get: operations["GoogleOAuthController_googleStart"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/google/callback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Google OAuth callback */
        get: operations["GoogleOAuthController_googleCallback"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Login with email and password (customer surface) */
        post: operations["AuthController_login"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Logout and clear auth cookies
         * @description Revokes and clears only the resolved surface. Cookie sessions must send the surface CSRF header (X-CSRF-Token) and an allowlisted Origin.
         */
        post: operations["AuthController_logout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get current authenticated user
         * @description Also returns the session CSRF token for cookie-authenticated callers, so a frontend that lost its in-memory copy (new tab, OAuth redirect) can recover it without rotating the session.
         */
        get: operations["AuthController_getMe"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/refresh": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Refresh access token
         * @description Cookie sessions must send the surface CSRF header (X-CSRF-Token) and an allowlisted Origin; a body-only `refresh_token` call (no session cookies) is treated as a non-browser client and is CSRF-exempt. The refresh token is rotated; the CSRF token is NOT: the value of the existing CSRF cookie is kept (and returned in `csrf_token`), so other tabs holding it stay valid. A request with no CSRF cookie (body-only client) gets a new one. Rate limited per session cookie and per IP.
         */
        post: operations["AuthController_refresh"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/register": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Register a new user */
        post: operations["AuthController_register"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/register/resend": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Resend the sign-up confirmation code */
        post: operations["AuthController_registerResend"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/register/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Start a sign-up and email a 6-digit confirmation code
         * @description Always answers the same, whether or not the address already has an account. The returned `signupToken` binds the confirmation to this browser: keep it in sessionStorage and send it with the code.
         */
        post: operations["AuthController_registerStart"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/register/verify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Confirm the emailed code, create the account and sign in */
        post: operations["AuthController_registerVerify"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/resend-verification": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Resend verification email */
        post: operations["AuthController_resendVerification"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/reset-password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Reset password with token */
        post: operations["AuthController_resetPassword"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/sessions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List active auth sessions
         * @description Returns live (non-revoked, non-expired) sessions for the current user. Does not include refresh tokens or hashes.
         */
        get: operations["AuthController_listSessions"];
        put?: never;
        post?: never;
        /**
         * Revoke all auth sessions
         * @description Revokes every live session for the user, including the current one. Access JWTs for revoked sessions fail on the next request.
         */
        delete: operations["AuthController_revokeAllSessions"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/sessions/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Revoke one auth session */
        delete: operations["AuthController_revokeSession"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/verify-email": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Verify email with token */
        post: operations["AuthController_verifyEmail"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/banks": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Nigerian banks (for payout profile setup) */
        get: operations["BanksController_listBanks"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/banks/resolve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Resolve account name from account number and bank code */
        get: operations["BanksController_resolveAccount"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/campaigns": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List my campaigns */
        get: operations["CampaignsController_findAll"];
        put?: never;
        /** Create a campaign */
        post: operations["CampaignsController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/campaigns/summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Summary of my campaigns (count and amount raised) */
        get: operations["CampaignsController_summary"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/campaigns/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get owned campaign detail (offers + price guidance + revision) */
        get: operations["CampaignsController_findOne"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update owned DRAFT campaign basics (expectedRevision required) */
        patch: operations["CampaignsController_update"];
        trace?: never;
    };
    "/v1/campaigns/{id}/offers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Add campaign offer (product + owned design + price) atomically */
        post: operations["CampaignsController_addOffer"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/campaigns/{id}/offers/{offerId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Remove campaign offer atomically */
        delete: operations["CampaignsController_removeOffer"];
        options?: never;
        head?: never;
        /** Update campaign offer atomically */
        patch: operations["CampaignsController_updateOffer"];
        trace?: never;
    };
    "/v1/campaigns/{id}/orders": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List campaign orders (organizer) */
        get: operations["CampaignsController_getCampaignOrders"];
        put?: never;
        /** Create campaign order */
        post: operations["CampaignsController_createCampaignOrder"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/campaigns/{id}/orders/quote": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Get campaign order quote */
        post: operations["CampaignsController_quoteCampaignOrder"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/campaigns/{id}/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Owner DRAFT preview (TTW-031 shape, watermarked, non-purchasable) */
        get: operations["CampaignsController_preview"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/campaigns/{id}/price-guidance": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Minimum selling-price guidance (no cost leak) */
        get: operations["CampaignsController_priceGuidance"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/campaigns/{id}/products": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Add product to campaign (deprecated — use POST :id/offers)
         * @deprecated
         */
        post: operations["CampaignsController_addProduct"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/campaigns/{id}/submit-for-review": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Submit campaign for admin review (DRAFT → REVIEW) */
        post: operations["CampaignsController_submitForReview"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/categories": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List all categories */
        get: operations["CategoriesController_findAll"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/categories/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get category by ID */
        get: operations["CategoriesController_findOne"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/design-assets/upload": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Upload a design asset (image layer) */
        post: operations["DesignAssetsController_upload"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/design-assets/{id}/file": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a private design asset (image bytes) */
        get: operations["DesignAssetsController_file"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/design-assets/{id}/link": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get a short-lived signed link to a private design asset */
        get: operations["DesignAssetsController_link"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/designs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List my designs */
        get: operations["DesignsController_findAll"];
        put?: never;
        /** Create a design */
        post: operations["DesignsController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/designs/options": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** My designs for a picker (id, name, status) */
        get: operations["DesignsController_options"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/designs/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get design by ID */
        get: operations["DesignsController_findOne"];
        put?: never;
        post?: never;
        /** Delete a design */
        delete: operations["DesignsController_remove"];
        options?: never;
        head?: never;
        /** Update a design */
        patch: operations["DesignsController_update"];
        trace?: never;
    };
    "/v1/designs/{id}/duplicate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Duplicate a design */
        post: operations["DesignsController_duplicate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/designs/{id}/print-files": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Which faces of a design need a print file
         * @description One entry per face that holds artwork. `current` is true when the stored print file was drawn from exactly the saved face and print area.
         */
        get: operations["DesignsController_printFileStatus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/designs/{id}/print-files/{viewKey}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Upload the print file of one face of a design */
        put: operations["DesignsController_uploadPrintFile"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/designs/{id}/share": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create an expiring digested share link for a design */
        post: operations["DesignsController_share"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/designs/{id}/share-links": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List share links for a design (no plaintext tokens) */
        get: operations["DesignsController_listShareLinks"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/designs/{id}/share-links/{linkId}/revoke": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Revoke a design share link (idempotent) */
        post: operations["DesignsController_revokeShareLink"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/designs/{id}/thumbnail": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a design thumbnail (image bytes) */
        get: operations["DesignsController_thumbnail"];
        put?: never;
        /** Upload design thumbnail */
        post: operations["DesignsController_uploadThumbnail"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/geo/states": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List the states offered in address forms */
        get: operations["GeoController_listStates"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/geo/states/{code}/lgas": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List the LGAs of a state */
        get: operations["GeoController_listLgas"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Health check endpoint */
        get: operations["AppController_getHealth"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/health/live": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Liveness — process is up (no dependency checks) */
        get: operations["AppController_getLive"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/health/ready": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Readiness — required dependencies are reachable */
        get: operations["AppController_getReady"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/inventory/variant/{variantId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get inventory for a variant of a published product */
        get: operations["InventoryController_getByVariantId"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/moderation/appeals": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List own moderation appeals */
        get: operations["ModerationAppealsController_list"];
        put?: never;
        /** Create an appeal for an eligible decision */
        post: operations["ModerationAppealsController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/moderation/appeals/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get one own appeal (customer-safe decision fields only) */
        get: operations["ModerationAppealsController_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/moderation/appeals/{id}/withdraw": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Withdraw a PENDING appeal */
        post: operations["ModerationAppealsController_withdraw"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/notifications/unsubscribe": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Apply signed unsubscribe token (optional categories only)
         * @description Public endpoint using HMAC token — no session required. Returns generic success to avoid user enumeration.
         */
        post: operations["NotificationUnsubscribeController_unsubscribe"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/orders": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List my orders */
        get: operations["OrdersController_findAll"];
        put?: never;
        /** Create an order */
        post: operations["OrdersController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/orders/quote": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Get order quote (standard) */
        post: operations["OrdersController_quote"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/orders/summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Summary of my orders (counts and latest placed) */
        get: operations["OrdersController_summary"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/orders/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get my order detail (customer-safe projection)
         * @description Returns the TTW-033 customer order detail DTO. Other-user and missing ids both yield 404. Does not expose provider raw events, idempotency keys, internal notes, or the mutable address relation.
         */
        get: operations["OrdersController_findOne"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/orders/{id}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Cancel my unpaid order
         * @description Only an order still awaiting payment can be cancelled (TTW-041 `CANCEL_ALLOWED_UNPAID`). Its reserved stock is returned and any open payment attempt is closed in the same step. A payment that still arrives afterwards is recorded and refunded by an admin (TTW-088). Other-user and missing ids both yield 404.
         */
        post: operations["OrdersController_cancel"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/orders/{id}/initiate-payment": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Initiate payment for order */
        post: operations["OrdersController_initiatePayment"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/orders/{id}/invoice": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Download the VAT invoice of my paid order
         * @description TTW-108. The invoice is issued on the first download and is the same file afterwards. Another user's order and a missing order both answer 404. An order that is not paid (or has no recorded VAT) answers 400 `INVOICE_ORDER_NOT_ELIGIBLE`; missing seller details answer 409 `INVOICE_SELLER_DETAILS_MISSING`.
         */
        get: operations["OrderInvoiceController_download"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organiser/applications": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Submit an organiser application */
        post: operations["OrganizerApplicationsController_submit"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organiser/applications/eligibility": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get organiser application eligibility and status */
        get: operations["OrganizerApplicationsController_getEligibility"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organiser/applications/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get latest organiser application status */
        get: operations["OrganizerApplicationsController_getStatus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organiser/applications/{id}/withdraw": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Withdraw a PENDING organiser application */
        post: operations["OrganizerApplicationsController_withdraw"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payout-profiles": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List my payout profiles */
        get: operations["PayoutProfilesController_findAll"];
        put?: never;
        /** Create payout profile */
        post: operations["PayoutProfilesController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payout-profiles/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get payout profile by ID */
        get: operations["PayoutProfilesController_findOne"];
        put?: never;
        post?: never;
        /** Delete payout profile */
        delete: operations["PayoutProfilesController_remove"];
        options?: never;
        head?: never;
        /** Update payout profile */
        patch: operations["PayoutProfilesController_update"];
        trace?: never;
    };
    "/v1/privacy/erasure": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Close account and erase/anonymise personal data (password re-auth; blocked by open obligations) */
        post: operations["PrivacyController_requestErasure"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/privacy/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Request a personal data export (password re-auth required) */
        post: operations["PrivacyController_requestExport"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/privacy/requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List own privacy / DSAR requests */
        get: operations["PrivacyController_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/privacy/requests/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get one privacy request with action evidence */
        get: operations["PrivacyController_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/privacy/requests/{id}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Cancel a pending export or revoke an unexpired completed export */
        post: operations["PrivacyController_cancel"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/privacy/requests/{id}/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Download a packaged export (password re-auth; TTL-bound) */
        post: operations["PrivacyController_downloadExport"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/products": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List products (catalogue) */
        get: operations["ProductsController_findAll"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/products/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get product by ID */
        get: operations["ProductsController_findOne"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/products/{id}/like": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read my like on a product and its like count */
        get: operations["ProductLikesController_getState"];
        /**
         * Like a product
         * @description Idempotent: liking a product already liked changes nothing.
         */
        put: operations["ProductLikesController_like"];
        post?: never;
        /**
         * Remove my like from a product
         * @description Idempotent: removing a like that does not exist changes nothing.
         */
        delete: operations["ProductLikesController_unlike"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/products/{id}/workshop": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Design Workshop context for a product */
        get: operations["ProductsController_getWorkshop"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/public/designs/{shareToken}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get shared design by share token */
        get: operations["PublicDesignsController_findByShareToken"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/public/designs/{shareToken}/assets/{designAssetId}/file": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a customer image used by a shared design */
        get: operations["PublicDesignsController_sharedAssetFile"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/public/fundraisers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List indexable public fundraiser slugs
         * @description Returns ACTIVE, in-window campaign slugs for sitemap generation. Does not expose private campaign fields.
         */
        get: operations["PublicFundraisersController_listIndexable"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/public/fundraisers/{slug}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get public fundraiser by slug
         * @description Returns ACTIVE, in-window campaigns with disclosure-safe sellable offers (policy public-campaign-offer/v1-interim-2026-08-21). Does not expose SKU, cost basis, moderation notes, or exact inventory.
         */
        get: operations["PublicFundraisersController_getBySlug"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/addresses": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get all shipping addresses */
        get: operations["AddressesController_findAll"];
        put?: never;
        /** Create a new shipping address */
        post: operations["AddressesController_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/addresses/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get a shipping address by ID */
        get: operations["AddressesController_findUnique"];
        put?: never;
        post?: never;
        /** Delete a shipping address */
        delete: operations["AddressesController_remove"];
        options?: never;
        head?: never;
        /** Update a shipping address */
        patch: operations["AddressesController_update"];
        trace?: never;
    };
    "/v1/users/notification-preferences": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get optional notification preferences (TTW-043)
         * @description Returns mutable category/channel preferences. Required security/transactional notices are not listed as disableable.
         */
        get: operations["NotificationPreferencesController_getPreferences"];
        /** Update optional notification preferences */
        put: operations["NotificationPreferencesController_updatePreferences"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/notification-preferences/marketing-consent": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Record explicit marketing email/SMS consent before opt-in */
        post: operations["NotificationPreferencesController_grantMarketingConsent"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/profile": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get current user profile */
        get: operations["UsersController_getProfile"];
        /** Update current user profile */
        put: operations["UsersController_updateProfile"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/profile/avatar": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read the current user profile picture */
        get: operations["UsersController_getAvatar"];
        put?: never;
        /** Upload the current user profile picture */
        post: operations["UsersController_uploadAvatar"];
        /** Remove the current user profile picture */
        delete: operations["UsersController_removeAvatar"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        AcceptAdminInvitationDto: {
            /**
             * @description The password for the new admin account. Same strength rules as a password reset.
             * @example Str0ng!Passw0rd
             */
            password: string;
            /** @description Token from the invitation link. It travels in the URL fragment, which the browser never sends to a server; the admin page reads it and posts it here. */
            token: string;
        };
        AddCampaignOfferDto: {
            /** @example design-1 */
            designId: string;
            /**
             * @description Expected draftRevision; stale values yield 409 CAMPAIGN_STALE_REVISION
             * @example 1
             */
            expectedRevision: number;
            /**
             * @description Selling price in NGN major units (≥ current server floor)
             * @example 15000
             */
            price: number;
            /** @example prod-1 */
            productId: string;
        };
        AddCampaignProductDto: {
            /** @example design-1 */
            designId?: string;
            /**
             * @description Campaign selling price (NGN)
             * @example 15000
             */
            price?: number;
            /** @example prod-1 */
            productId: string;
        };
        AdminBroadcastEmailDto: {
            /** @enum {string} */
            audience: "USER_IDS" | "VERIFIED_CUSTOMERS" | "VERIFIED_CUSTOMERS_AND_ORGANIZERS" | "VERIFIED_ORGANIZERS";
            /**
             * @description If true, returns recipient count and sample emails only; no rows queued.
             * @default false
             */
            dryRun: boolean;
            /** @description HTML body (sanitized server-side). Use simple markup; scripts removed. */
            htmlBody: string;
            /** @example Holiday shipping update */
            subject: string;
            /** @description Required when audience is USER_IDS */
            userIds?: string[];
        };
        AdminBulkPricingListItemDto: {
            currency: string;
            id: string;
            maxQuantity?: number | null;
            minQuantity: number;
            /** @description Decimal amount */
            pricePerUnit: string;
            /** @description Product: id, name, slug */
            product: {
                [key: string]: unknown;
            };
            productId: string;
            /** @description Variant: id, name, sku */
            variant?: {
                [key: string]: unknown;
            } | null;
            variantId?: string | null;
        };
        AdminCampaignDetailResponseDto: {
            approvedRevision: number | null;
            /** Format: date-time */
            createdAt: string;
            /** @example NGN */
            currency: string;
            currentAmount?: number | null;
            description?: string | null;
            draftRevision: number;
            /** Format: date-time */
            endDate?: string | null;
            goalAmount?: number | null;
            id: string;
            moderationNotes?: string | null;
            moderationStatus?: string | null;
            organizer: {
                /** @example organiser@example.com */
                email: string;
                firstName: string | null;
                id: string;
                lastName: string | null;
            };
            payoutModeOverride?: string | null;
            products: {
                design: {
                    id: string;
                    moderationNotes: string | null;
                    /** @example APPROVED */
                    moderationStatus: string;
                    name: string;
                    thumbnailUrl: string | null;
                } | null;
                id: string;
                prices: {
                    /**
                     * @description Decimal amount as a string, without trailing zeros
                     * @example 7500
                     */
                    amount: string;
                    /** @example NGN */
                    currency: string;
                }[];
                product: {
                    id: string;
                    /** @example Classic Tee */
                    name: string;
                    /** @example classic-tee */
                    slug: string;
                    /** @example ACTIVE */
                    status: string;
                    /** @description Thumbnail of the product (THUMB derivative of its THUMBNAIL image), or null when it has none. */
                    thumbnailUrl: string | null;
                };
            }[];
            readiness: {
                approvedRevision: number | null;
                blockers: {
                    /** @example NO_OFFERS */
                    code: string;
                    /** @example Add at least one product offer. */
                    message: string;
                }[];
                draftRevision: number;
                /**
                 * @description Which checks ran: to submit, to activate or to resume the campaign.
                 * @example activate
                 * @enum {string}
                 */
                phase: "activate" | "resume" | "submit";
                ready: boolean;
                warnings: {
                    /** @example NO_OFFERS */
                    code: string;
                    /** @example Add at least one product offer. */
                    message: string;
                }[];
            };
            readinessPolicyVersion: string;
            rejectionReason?: string | null;
            slug: string;
            /** Format: date-time */
            startDate?: string | null;
            /** @example REVIEW */
            status: string;
            story?: string | null;
            title: string;
            /** Format: date-time */
            updatedAt: string;
        };
        AdminCampaignListItemDto: {
            /** Format: date-time */
            createdAt: string;
            currency: string;
            /** @description Decimal amount */
            currentAmount?: Record<string, never> | null;
            /** @description Decimal amount */
            goalAmount?: Record<string, never> | null;
            id: string;
            moderationNotes?: string | null;
            moderationStatus: "APPROVED" | "FLAGGED" | "PENDING" | "REJECTED";
            /** @description Organiser: id, email, firstName, lastName */
            organizer: {
                [key: string]: unknown;
            };
            payoutModeOverride?: string | null;
            /** @description Products with their design moderation status */
            products: {
                [key: string]: unknown;
            }[];
            rejectionReason?: string | null;
            slug: string;
            status: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
            title: string;
            /** Format: date-time */
            updatedAt: string;
        };
        AdminCampaignOfferDesignDto: {
            id: string;
            moderationNotes: string | null;
            /** @example APPROVED */
            moderationStatus: string;
            name: string;
            thumbnailUrl: string | null;
        };
        AdminCampaignOfferDto: {
            design: {
                id: string;
                moderationNotes: string | null;
                /** @example APPROVED */
                moderationStatus: string;
                name: string;
                thumbnailUrl: string | null;
            } | null;
            id: string;
            prices: {
                /**
                 * @description Decimal amount as a string, without trailing zeros
                 * @example 7500
                 */
                amount: string;
                /** @example NGN */
                currency: string;
            }[];
            product: {
                id: string;
                /** @example Classic Tee */
                name: string;
                /** @example classic-tee */
                slug: string;
                /** @example ACTIVE */
                status: string;
                /** @description Thumbnail of the product (THUMB derivative of its THUMBNAIL image), or null when it has none. */
                thumbnailUrl: string | null;
            };
        };
        AdminCampaignOfferPriceDto: {
            /**
             * @description Decimal amount as a string, without trailing zeros
             * @example 7500
             */
            amount: string;
            /** @example NGN */
            currency: string;
        };
        AdminCampaignOfferProductDto: {
            id: string;
            /** @example Classic Tee */
            name: string;
            /** @example classic-tee */
            slug: string;
            /** @example ACTIVE */
            status: string;
            /** @description Thumbnail of the product (THUMB derivative of its THUMBNAIL image), or null when it has none. */
            thumbnailUrl: string | null;
        };
        AdminCampaignOrganizerDto: {
            /** @example organiser@example.com */
            email: string;
            firstName: string | null;
            id: string;
            lastName: string | null;
        };
        AdminCampaignReadinessDto: {
            approvedRevision: number | null;
            blockers: {
                /** @example NO_OFFERS */
                code: string;
                /** @example Add at least one product offer. */
                message: string;
            }[];
            draftRevision: number;
            /**
             * @description Which checks ran: to submit, to activate or to resume the campaign.
             * @example activate
             * @enum {string}
             */
            phase: "activate" | "resume" | "submit";
            ready: boolean;
            warnings: {
                /** @example NO_OFFERS */
                code: string;
                /** @example Add at least one product offer. */
                message: string;
            }[];
        };
        AdminCampaignReadinessIssueDto: {
            /** @example NO_OFFERS */
            code: string;
            /** @example Add at least one product offer. */
            message: string;
        };
        AdminCategoryListItemDto: {
            /** Format: date-time */
            createdAt: string;
            description?: string | null;
            id: string;
            name: string;
            slug: string;
            /** Format: date-time */
            updatedAt: string;
        };
        AdminDesignListItemDto: {
            /** Format: date-time */
            createdAt: string;
            id: string;
            moderationNotes?: string | null;
            moderationStatus: "APPROVED" | "FLAGGED" | "PENDING" | "REJECTED";
            name: string;
            /** @description Product: id, name, slug */
            product: {
                [key: string]: unknown;
            };
            thumbnailUrl?: string | null;
            /** @description Owner: id, email, firstName, lastName */
            user: {
                [key: string]: unknown;
            };
        };
        AdminMediaListItemDto: {
            /** Format: date-time */
            createdAt: string;
            id: string;
            moderationStatus: "APPROVED" | "FLAGGED" | "PENDING" | "REJECTED";
            scanStatus: string;
            status: string;
        };
        AdminMfaRecoverDto: {
            /** @description Short-lived MFA challenge JWT from POST /auth/admin/login (not a session) */
            mfa_token: string;
            /**
             * @description Single-use recovery code (XXXX-XXXX)
             * @example A1B2-C3D4
             */
            recovery_code: string;
        };
        AdminMfaTokenDto: {
            /** @description Short-lived MFA challenge JWT from POST /auth/admin/login (not a session) */
            mfa_token: string;
        };
        AdminMfaTotpDto: {
            /** @description Short-lived MFA challenge JWT from POST /auth/admin/login (not a session) */
            mfa_token: string;
            /**
             * @description 6-digit TOTP code from the authenticator app
             * @example 123456
             */
            totp: string;
        };
        AdminOrderListItemDto: {
            /** Format: date-time */
            createdAt: string;
            currency: string;
            id: string;
            /** @description Order lines with product and variant summaries */
            items: {
                [key: string]: unknown;
            }[];
            paymentStatus: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
            status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
            /** @description Decimal amount */
            totalAmount: string;
            user: {
                email: string;
                firstName?: string | null;
                id: string;
                lastName?: string | null;
            };
        };
        AdminOrderListUserDto: {
            email: string;
            firstName?: string | null;
            id: string;
            lastName?: string | null;
        };
        AdminPayoutRunListItemDto: {
            /** Format: date-time */
            approvedAt?: Record<string, never> | null;
            /** Format: date-time */
            cutoffAt?: Record<string, never> | null;
            /** Format: date-time */
            executedAt?: Record<string, never> | null;
            id: string;
            mode: "AUTO_APPROVAL_REQUIRED" | "AUTO_EXECUTE" | "MANUAL";
            /** @description Payouts of the run: id, campaignId, amount, status, providerRef */
            payouts: {
                [key: string]: unknown;
            }[];
            /** Format: date-time */
            scheduledFor: string;
            status: "APPROVED" | "CANCELLED" | "COMPLETED" | "DRAFT" | "EXECUTING" | "PENDING_APPROVAL";
        };
        AdminProductListItemDto: {
            /** @description Counts: views, variants */
            _count: {
                [key: string]: unknown;
            };
            /** @description Category: id, name, slug */
            category?: {
                [key: string]: unknown;
            } | null;
            description?: string | null;
            expressProduction: boolean;
            id: string;
            isBestSeller: boolean;
            name: string;
            slug: string;
            status: "ACTIVE" | "ARCHIVED" | "DRAFT";
            thumbnailUrl?: string | null;
            /** Format: date-time */
            updatedAt: string;
        };
        AdminRefundDetailDto: {
            /** @description Decimal amount */
            amount: string;
            /** Format: date-time */
            createdAt: string;
            currency: string;
            customer: {
                email: string;
                firstName?: string | null;
                id: string;
                lastName?: string | null;
            };
            id: string;
            /** @description `reason` without its code */
            note: string | null;
            order: {
                /** Format: date-time */
                createdAt: string;
                currency: string;
                id: string;
                paymentStatus: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
                status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                /** @description Decimal amount */
                totalAmount: string;
            };
            /** @description Order the refund belongs to */
            orderId: string;
            /** @description Up to 20 other refunds of the same order, newest first */
            otherRefunds: {
                /** @description Decimal amount */
                amount: string;
                /** Format: date-time */
                createdAt: string;
                currency: string;
                id: string;
                status: "FAILED" | "INITIATED" | "NEEDS_ATTENTION" | "PROCESSING" | "SUCCEEDED";
            }[];
            /** @description The captured payment this refund targets, if recorded */
            payment: {
                /** @description Decimal amount */
                amount: string;
                /** Format: date-time */
                createdAt: string;
                currency: string;
                id: string;
                providerRef: string | null;
                status: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
            } | null;
            /** @description Paystack refund reference; null until Paystack has answered (never the internal placeholder) */
            providerRef: string | null;
            /** @description Text given when the refund was started: the reason code, then the note (`CODE: note`), or the note alone */
            reason: string | null;
            /** @description The reason code of the refund: its own column (TTW-369), or, for older refunds without it, the start of `reason` when that is a known code */
            reasonCode: string | null;
            /** @description True once Paystack holds the refund (a provider reference exists) */
            sentToProvider: boolean;
            /**
             * Format: date-time
             * @description When the provider confirmation was applied; null until then
             */
            settledAt: string | null;
            status: "FAILED" | "INITIATED" | "NEEDS_ATTENTION" | "PROCESSING" | "SUCCEEDED";
            /** @description True when the refund needs attention, or is still in flight after the stuck delay (24 hours by default). Same rule as the stuck alert and the "stuck" status filter (TTW-370) */
            stuck: boolean;
            /** Format: date-time */
            updatedAt: string;
        };
        AdminRefundDetailOrderDto: {
            /** Format: date-time */
            createdAt: string;
            currency: string;
            id: string;
            paymentStatus: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
            status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
            /** @description Decimal amount */
            totalAmount: string;
        };
        AdminRefundDetailOtherDto: {
            /** @description Decimal amount */
            amount: string;
            /** Format: date-time */
            createdAt: string;
            currency: string;
            id: string;
            status: "FAILED" | "INITIATED" | "NEEDS_ATTENTION" | "PROCESSING" | "SUCCEEDED";
        };
        AdminRefundDetailPaymentDto: {
            /** @description Decimal amount */
            amount: string;
            /** Format: date-time */
            createdAt: string;
            currency: string;
            id: string;
            providerRef: string | null;
            status: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
        };
        AdminRefundListCustomerDto: {
            email: string;
            firstName?: string | null;
            id: string;
            lastName?: string | null;
        };
        AdminRefundListItemDto: {
            /** @description Decimal amount */
            amount: string;
            /** Format: date-time */
            createdAt: string;
            currency: string;
            customer: {
                email: string;
                firstName?: string | null;
                id: string;
                lastName?: string | null;
            };
            id: string;
            /** @description `reason` without its code */
            note: string | null;
            /** @description Order the refund belongs to */
            orderId: string;
            /** @description Paystack refund reference; null until Paystack has answered (never the internal placeholder) */
            providerRef: string | null;
            /** @description Text given when the refund was started: the reason code, then the note (`CODE: note`), or the note alone */
            reason: string | null;
            /** @description The reason code of the refund: its own column (TTW-369), or, for older refunds without it, the start of `reason` when that is a known code */
            reasonCode: string | null;
            /**
             * Format: date-time
             * @description When the provider confirmation was applied; null until then
             */
            settledAt: string | null;
            status: "FAILED" | "INITIATED" | "NEEDS_ATTENTION" | "PROCESSING" | "SUCCEEDED";
            /** @description True when the refund needs attention, or is still in flight after the stuck delay (24 hours by default). Same rule as the stuck alert and the "stuck" status filter (TTW-370) */
            stuck: boolean;
            /** Format: date-time */
            updatedAt: string;
        };
        AdminRoleViewDto: {
            /** @description Admins holding the role */
            adminCount: number;
            description: string;
            id: string;
            isSystem: boolean;
            name: string;
            permissions: string[];
        };
        AdminUpdatePayoutProfileStatusDto: {
            /**
             * @description VERIFIED required for selection. SUSPENDED/REJECTED block payouts. SUPERSEDED is for superseded destinations.
             * @enum {string}
             */
            status: "PENDING_VERIFICATION" | "REJECTED" | "SUPERSEDED" | "SUSPENDED" | "VERIFIED";
        };
        AdminUserAddressDto: {
            addressLine1: string;
            addressLine2: string | null;
            city: string;
            country: string;
            id: string;
            isDefault: boolean;
            landmark: string | null;
            phone: string | null;
            postalCode: string | null;
            recipientName: string | null;
            state: string;
        };
        AdminUserCountsDto: {
            /** @description Campaigns the account organises */
            campaigns: number;
            designs: number;
            orders: number;
            /** @description Payouts the account receives */
            payouts: number;
        };
        AdminUserDetailsDto: {
            /** @description Default address first, then newest */
            addresses: {
                addressLine1: string;
                addressLine2: string | null;
                city: string;
                country: string;
                id: string;
                isDefault: boolean;
                landmark: string | null;
                phone: string | null;
                postalCode: string | null;
                recipientName: string | null;
                state: string;
            }[];
            counts: {
                /** @description Campaigns the account organises */
                campaigns: number;
                designs: number;
                orders: number;
                /** @description Payouts the account receives */
                payouts: number;
            };
            /** Format: date-time */
            createdAt: string;
            email: string;
            /** Format: date-time */
            emailVerifiedAt: string | null;
            firstName: string;
            id: string;
            /** Format: date-time */
            lastLoginAt: string | null;
            lastName: string;
            organizerApplication: {
                /** Format: date-time */
                createdAt: string;
                customerVisibleReason: string | null;
                intendedUse: string;
                organisationName: string;
                /** Format: date-time */
                reviewedAt: string | null;
                status: "APPROVED" | "PENDING" | "REJECTED" | "WITHDRAWN";
            } | null;
            phone: string | null;
            role: "ADMIN" | "CUSTOMER" | "ORGANIZER";
            status: "ACTIVE" | "DELETED" | "SUSPENDED";
        };
        AdminUserOrganizerApplicationDto: {
            /** Format: date-time */
            createdAt: string;
            customerVisibleReason: string | null;
            intendedUse: string;
            organisationName: string;
            /** Format: date-time */
            reviewedAt: string | null;
            status: "APPROVED" | "PENDING" | "REJECTED" | "WITHDRAWN";
        };
        ApproveManualAdjustmentDto: {
            /** @description Approver note */
            approvalReason?: string;
        };
        ApproveOrganizerApplicationDto: {
            internalNotes?: string;
        };
        AssignAdminRoleDto: {
            /** @description Id of the admin role to give */
            roleId: string;
        };
        AuditLogActorDto: {
            /** @description First and last name, or the e-mail when there is no name */
            displayName: string;
            id: string;
            /** @enum {string} */
            role: "ADMIN" | "CUSTOMER" | "ORGANIZER";
        };
        AuditLogItemDto: {
            /** @example UPDATE */
            action: string;
            /** @description null when the account no longer exists or the change was made by the system */
            actor: {
                /** @description First and last name, or the e-mail when there is no name */
                displayName: string;
                id: string;
                /** @enum {string} */
                role: "ADMIN" | "CUSTOMER" | "ORGANIZER";
            } | null;
            /** @description Values after the change (secrets masked) */
            after?: Record<string, never> | null;
            /** @description Values before the change (secrets masked) */
            before?: Record<string, never> | null;
            /** @description Top-level fields that differ between before and after */
            changedFields: string[];
            entityId: string;
            entityType: string;
            /** @example catalog.variant_price.update */
            eventName: string;
            /** @example catalog */
            family: string;
            id: string;
            metadata?: Record<string, never> | null;
            note?: Record<string, never> | null;
            /** Format: date-time */
            occurredAt: string;
            /** @example SUCCESS */
            outcome: string;
            requestId?: Record<string, never> | null;
            /** @example ADMIN_API */
            source: string;
            targetId?: Record<string, never> | null;
            targetType?: Record<string, never> | null;
            /** @description True when before, after or metadata was too large and was cut */
            truncated: boolean;
        };
        AuditLogPageDto: {
            items: {
                /** @example UPDATE */
                action: string;
                /** @description null when the account no longer exists or the change was made by the system */
                actor: {
                    /** @description First and last name, or the e-mail when there is no name */
                    displayName: string;
                    id: string;
                    /** @enum {string} */
                    role: "ADMIN" | "CUSTOMER" | "ORGANIZER";
                } | null;
                /** @description Values after the change (secrets masked) */
                after?: Record<string, never> | null;
                /** @description Values before the change (secrets masked) */
                before?: Record<string, never> | null;
                /** @description Top-level fields that differ between before and after */
                changedFields: string[];
                entityId: string;
                entityType: string;
                /** @example catalog.variant_price.update */
                eventName: string;
                /** @example catalog */
                family: string;
                id: string;
                metadata?: Record<string, never> | null;
                note?: Record<string, never> | null;
                /** Format: date-time */
                occurredAt: string;
                /** @example SUCCESS */
                outcome: string;
                requestId?: Record<string, never> | null;
                /** @example ADMIN_API */
                source: string;
                targetId?: Record<string, never> | null;
                targetType?: Record<string, never> | null;
                /** @description True when before, after or metadata was too large and was cut */
                truncated: boolean;
            }[];
            nextCursor: string | null;
        };
        CampaignOrderItemDto: {
            designId: string | null;
            /** @example item-1 */
            id: string;
            /** @description What the order cost the organiser to produce, per unit */
            organizerCostBasis: string | null;
            product: {
                /** @example prod-1 */
                id: string;
                /** @example Classic Tee */
                name: string;
                /** @example classic-tee */
                slug: string;
            };
            /** @example prod-1 */
            productId: string;
            /** @example 2 */
            quantity: number;
            /** @example 7500 */
            unitBasePrice: string;
            /** @example 0 */
            unitDiscountAmount: string;
            /**
             * @description Decimal amount as a string, without trailing zeros
             * @example 8000
             */
            unitFinalPrice: string;
            /** @example 500 */
            unitViewSurcharge: string;
            variant: {
                /** @example var-1 */
                id: string;
                /** @example Black / L */
                name: string;
                /** @example TEE-BLK-L */
                sku: string;
            };
            /** @example var-1 */
            variantId: string;
        };
        CampaignOrderProductDto: {
            /** @example prod-1 */
            id: string;
            /** @example Classic Tee */
            name: string;
            /** @example classic-tee */
            slug: string;
        };
        CampaignOrderResponseDto: {
            /** Format: date-time */
            cancelledAt: string | null;
            /** Format: date-time */
            createdAt: string;
            /** @example NGN */
            currency: string;
            /** @example 0 */
            discountAmount: string;
            /** Format: date-time */
            expiresAt: string | null;
            /** @example order-1 */
            id: string;
            items: {
                designId: string | null;
                /** @example item-1 */
                id: string;
                /** @description What the order cost the organiser to produce, per unit */
                organizerCostBasis: string | null;
                product: {
                    /** @example prod-1 */
                    id: string;
                    /** @example Classic Tee */
                    name: string;
                    /** @example classic-tee */
                    slug: string;
                };
                /** @example prod-1 */
                productId: string;
                /** @example 2 */
                quantity: number;
                /** @example 7500 */
                unitBasePrice: string;
                /** @example 0 */
                unitDiscountAmount: string;
                /**
                 * @description Decimal amount as a string, without trailing zeros
                 * @example 8000
                 */
                unitFinalPrice: string;
                /** @example 500 */
                unitViewSurcharge: string;
                variant: {
                    /** @example var-1 */
                    id: string;
                    /** @example Black / L */
                    name: string;
                    /** @example TEE-BLK-L */
                    sku: string;
                };
                /** @example var-1 */
                variantId: string;
            }[];
            /** @example SUCCEEDED */
            paymentStatus: string;
            /** @example 1500 */
            shippingFee: string;
            /** @example PAID */
            status: string;
            /** @example 16000 */
            subtotalAmount: string;
            /** @example 17500 */
            totalAmount: string;
            /** Format: date-time */
            updatedAt: string;
        };
        CampaignOrderVariantDto: {
            /** @example var-1 */
            id: string;
            /** @example Black / L */
            name: string;
            /** @example TEE-BLK-L */
            sku: string;
        };
        CampaignOrdersPageResponseDto: {
            items: {
                /** Format: date-time */
                cancelledAt: string | null;
                /** Format: date-time */
                createdAt: string;
                /** @example NGN */
                currency: string;
                /** @example 0 */
                discountAmount: string;
                /** Format: date-time */
                expiresAt: string | null;
                /** @example order-1 */
                id: string;
                items: {
                    designId: string | null;
                    /** @example item-1 */
                    id: string;
                    /** @description What the order cost the organiser to produce, per unit */
                    organizerCostBasis: string | null;
                    product: {
                        /** @example prod-1 */
                        id: string;
                        /** @example Classic Tee */
                        name: string;
                        /** @example classic-tee */
                        slug: string;
                    };
                    /** @example prod-1 */
                    productId: string;
                    /** @example 2 */
                    quantity: number;
                    /** @example 7500 */
                    unitBasePrice: string;
                    /** @example 0 */
                    unitDiscountAmount: string;
                    /**
                     * @description Decimal amount as a string, without trailing zeros
                     * @example 8000
                     */
                    unitFinalPrice: string;
                    /** @example 500 */
                    unitViewSurcharge: string;
                    variant: {
                        /** @example var-1 */
                        id: string;
                        /** @example Black / L */
                        name: string;
                        /** @example TEE-BLK-L */
                        sku: string;
                    };
                    /** @example var-1 */
                    variantId: string;
                }[];
                /** @example SUCCEEDED */
                paymentStatus: string;
                /** @example 1500 */
                shippingFee: string;
                /** @example PAID */
                status: string;
                /** @example 16000 */
                subtotalAmount: string;
                /** @example 17500 */
                totalAmount: string;
                /** Format: date-time */
                updatedAt: string;
            }[];
            /** @example 20 */
            limit: number;
            /** @example 1 */
            page: number;
            summary: {
                /** @example NGN */
                currency: string;
                /** @example 77 */
                itemsSold: number;
                /**
                 * @description Paid orders, refunded and cancelled ones left out
                 * @example 30
                 */
                paidOrders: number;
                /** @example 480000 */
                paidTotal: string;
            };
            /**
             * @description All orders of the campaign
             * @example 45
             */
            total: number;
            /** @example 3 */
            totalPages: number;
        };
        CampaignOrdersSummaryDto: {
            /** @example NGN */
            currency: string;
            /** @example 77 */
            itemsSold: number;
            /**
             * @description Paid orders, refunded and cancelled ones left out
             * @example 30
             */
            paidOrders: number;
            /** @example 480000 */
            paidTotal: string;
        };
        /** @enum {string} */
        CampaignStatus: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
        ChangeAdminEmailDto: {
            /** @description The current password of the signed-in admin. */
            currentPassword: string;
            /**
             * @description The new sign-in address. It only takes effect once the link sent to it is used.
             * @example new.address@example.com
             */
            newEmail: string;
            /**
             * @description A fresh 6-digit code from the admin authenticator app.
             * @example 123456
             */
            totp: string;
        };
        ChangePasswordDto: {
            /** @description Current password */
            currentPassword: string;
            /** @example NewPassword123! */
            newPassword: string;
        };
        ConfirmAdminEmailChangeDto: {
            /** @description Token from the confirmation link. It travels in the URL fragment, which the browser never sends to a server; the admin page reads it and posts it here. */
            token: string;
        };
        CreateAddressDto: {
            /** @example 123 Main Street */
            addressLine1: string;
            /** @example Apt 4B */
            addressLine2?: string;
            /** @example Lagos */
            administrativeAreaLevel1?: string;
            /** @example Ikeja */
            administrativeAreaLevel2?: string;
            /** @example Lagos */
            city: string;
            /**
             * @default Nigeria
             * @example Nigeria
             */
            country: string;
            /**
             * @description ISO 3166-1 alpha-2 country code. Full-width and lower-case letters are folded to upper-case ASCII (for example NG); anything that is not a real code is refused with 400.
             * @default NG
             * @example NG
             */
            countryCode: string;
            /** @example Victoria Island */
            dependentLocality?: string;
            /** @example 12 Broad Street, Lagos, Nigeria */
            formattedAddress?: string;
            /** @example ChIJrTLr-GyuEmsRBfy61i59si0 */
            googlePlaceId?: string;
            /**
             * @description Plain-text delivery instructions (at most 500 characters). Send null to remove saved instructions.
             * @example Leave at gate
             */
            instructions?: string | null;
            /**
             * @default false
             * @example false
             */
            isDefault: boolean;
            /** @example Near the roundabout */
            landmark?: string;
            /** @example 6.5244 */
            latitude?: number;
            /**
             * @description LGA id. Only used for Nigerian addresses: for any other country it is ignored and stored as null.
             * @example cme4abcd1234
             */
            lgaId?: string;
            /** @example Lagos */
            locality?: string;
            /** @example 3.3792 */
            longitude?: number;
            /** @example +2348012345678 */
            phone?: string;
            /** @example 100001 */
            postalCode?: string;
            /**
             * @default MANUAL
             * @enum {string}
             */
            provider: "GOOGLE_PLACES" | "MANUAL" | "OTHER";
            /** @example John Doe */
            recipientName?: string;
            /** @example Lagos */
            state: string;
            /**
             * @description Code of the state. It identifies the state and decides the stored name; a state text that names another state is refused (ADDRESS_STATE_MISMATCH). Only used for Nigerian addresses: for any other country it is ignored and stored as null.
             * @example LA
             */
            stateCode?: string;
        };
        CreateAdminInvitationDto: {
            /** @description Id of the admin role the invitee receives. You can only choose a role whose permissions you all hold. */
            adminRoleId: string;
            /**
             * @description Address of the person to invite. Must not belong to any existing account, whatever its status.
             * @example new.admin@example.com
             */
            email: string;
            /** @example Nia */
            firstName: string;
            /** @example Okoro */
            lastName: string;
            /**
             * @description Why this person needs admin access. Kept in the audit log.
             * @example Joins the support rota
             */
            reason: string;
        };
        CreateAdminNotificationRouteDto: {
            /** @description Handlebars HTML body; omit to use built-in default */
            emailBodyTemplate?: Record<string, never>;
            /** @default [] */
            emailRecipients: string[];
            /** @default true */
            enabled: boolean;
            /** @example admin.order.placed */
            eventKey: string;
            /** @default default */
            name: string;
            /** @default false */
            notifyEmail: boolean;
            /** @default false */
            notifySlack: boolean;
            /** @default false */
            notifySms: boolean;
            slackWebhookUrl?: Record<string, never>;
            /** @description Handlebars SMS body; omit to use built-in default */
            smsBodyTemplate?: Record<string, never>;
            /** @default [] */
            smsRecipients: string[];
            /** @description Handlebars subject; omit to use built-in default for eventKey */
            subjectTemplate?: Record<string, never>;
        };
        CreateAdminRoleDto: {
            description?: string;
            /** @example Support */
            name: string;
            /**
             * @description Permission codes (see GET /admin/roles/permissions). You can only grant permissions you hold.
             * @example [
             *       "admins.invite"
             *     ]
             */
            permissions: string[];
        };
        CreateAppealDto: {
            /** @description Moderation decision id to appeal */
            decisionId: string;
            /** @description Owner statement (no binary evidence in slice 1) */
            statement: string;
        };
        CreateBulkPricingDto: {
            /** @example NGN */
            currency: string;
            /**
             * @description Maximum quantity (inclusive); omit for open-ended
             * @example 24
             */
            maxQuantity?: number;
            /**
             * @description Minimum quantity for this tier
             * @example 10
             */
            minQuantity: number;
            /**
             * @description Price per unit in this tier
             * @example 4500
             */
            pricePerUnit: number;
            productId: string;
            /** @description Variant-specific tier; omit for product-level */
            variantId?: string;
        };
        CreateCampaignDto: {
            /** @example Raising funds for our school */
            description?: string;
            /** @example 2025-02-28T23:59:59Z */
            endDate?: string;
            /** @example 500000 */
            goalAmount?: number;
            /** @example school-fundraiser-2025 */
            slug?: string;
            /** @example 2025-02-01T00:00:00Z */
            startDate?: string;
            /** @example Our story... */
            story?: string;
            /** @example School Fundraiser 2025 */
            title: string;
        };
        CreateCategoryDto: {
            /** @example Comfortable cotton t-shirts */
            description?: string;
            /** @example T-Shirts */
            name: string;
            /** @example t-shirts */
            slug?: string;
        };
        CreateDesignDto: {
            /**
             * @description Structured design data (version, views, layers per view)
             * @example {
             *       "productId": "prod-1",
             *       "version": 1,
             *       "views": {}
             *     }
             */
            designData: Record<string, never>;
            /** @example My Tee Design */
            name: string;
            /** @example prod-1 */
            productId: string;
        };
        CreateDesignShareDto: {
            /**
             * @default 7
             * @enum {number}
             */
            ttlDays: 1 | 30 | 7;
        };
        CreateDiscountDto: {
            /** @description Campaign IDs when scope is CAMPAIGN */
            campaignIds?: string[];
            /** @example SAVE10 */
            code?: string;
            /**
             * @description Required when type is FIXED
             * @example NGN
             */
            currency?: string;
            endAt?: string;
            maxRedemptions?: number;
            minOrderAmount?: number;
            /** @description Product IDs when scope is PRODUCT */
            productIds?: string[];
            /** @enum {string} */
            scope: "CAMPAIGN" | "ORDER" | "PRODUCT" | "VARIANT";
            startAt?: string;
            /**
             * @default ACTIVE
             * @enum {string}
             */
            status: "ACTIVE" | "INACTIVE";
            /** @enum {string} */
            type: "BULK" | "FIXED" | "PERCENTAGE";
            /**
             * @description For FIXED: amount; requires currency
             * @example 500
             */
            valueAmount?: number;
            /**
             * @description For PERCENTAGE: 0–100
             * @example 10
             */
            valuePercent?: number;
            /** @description Variant IDs when scope is VARIANT */
            variantIds?: string[];
        };
        CreateOptionDto: {
            /**
             * @description Unique per product. `colour` is saved as `color`.
             * @example size
             */
            code: string;
            /** @example Size */
            name: string;
            /** @example 0 */
            sortOrder?: number;
        };
        CreateOptionValueDto: {
            /** @example Large */
            displayName: string;
            /**
             * @description Free data of the value. On a color option it must be an object, and `hex`, when present, a hex color code (`#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa`).
             * @example {
             *       "hex": "#000000"
             *     }
             */
            metadata?: Record<string, never>;
            /** @example 0 */
            sortOrder?: number;
            /** @example L */
            valueCode: string;
        };
        CreateOrderDto: {
            /** @example Please pack the two hoodies separately */
            customerNote?: string | null;
            /**
             * @description Discount code (TTW-096), priced again when the order is created. See the quote request.
             * @example SAVE10
             */
            discountCode?: string;
            idempotencyKey?: string;
            items: {
                /** @example campaign-1 */
                campaignId?: string;
                /** @example design-1 */
                designId?: string;
                /** @example 2 */
                quantity: number;
                /** @example var-1 */
                variantId: string;
            }[];
            /**
             * @description Delivery option the customer chose, among the `shippingOptions` of a quote. Left out: STANDARD when the zone offers it, else its cheapest option. Refused with 409 SHIPPING_SERVICE_LEVEL_NOT_OFFERED when the zone does not offer it.
             * @example EXPRESS
             */
            serviceLevel?: string;
            /** @example addr-1 */
            shippingAddressId: string;
        };
        CreateOrderItemDto: {
            /** @example campaign-1 */
            campaignId?: string;
            /** @example design-1 */
            designId?: string;
            /** @example 2 */
            quantity: number;
            /** @example var-1 */
            variantId: string;
        };
        CreatePayoutProfileDto: {
            /** @example Account Name */
            accountName: string;
            /** @example 0123456789 */
            accountNumber: string;
            /**
             * @description Nigerian bank code. Slice 1 stub resolution may auto-verify; live mode leaves PENDING_VERIFICATION (TTW-042).
             * @example 058
             */
            bankCode: string;
            /** @example GTBank */
            bankName?: string;
            /** @example Personal */
            label: string;
        };
        CreatePayoutRunDto: {
            /**
             * @description Settlement cutoff (orders paid before this count)
             * @example 2025-03-15T23:59:59Z
             */
            cutoffAt: string;
            /**
             * @description MANUAL, AUTO_APPROVAL_REQUIRED, or AUTO_EXECUTE
             * @enum {string}
             */
            mode: "AUTO_APPROVAL_REQUIRED" | "AUTO_EXECUTE" | "MANUAL";
            /**
             * @description Scheduled execution time
             * @example 2025-03-22T00:00:00Z
             */
            scheduledFor: string;
        };
        CreatePrintAreaDto: {
            /** @example 0.5 */
            height: number;
            /** @example 6 */
            maxColors?: number;
            /** @example 5 */
            maxLayers?: number;
            /** @example false */
            rotationAllowed?: boolean;
            /** @example 0.6 */
            width: number;
            /** @example 0.1 */
            x: number;
            /** @example 0.2 */
            y: number;
        };
        CreateProductDto: {
            /** @example prod-cat-1 */
            categoryId: string;
            /** @example Soft cotton t-shirt */
            description?: string;
            /**
             * @description Shows the "2-Day Express Production Available" tag on the product card. Display only: it changes no price or delivery time.
             * @default false
             * @example true
             */
            expressProduction: boolean;
            /**
             * @description Real-life height of the item in millimetres. Admin reference only; does not affect shipping or price.
             * @example 700
             */
            heightMm?: number;
            /**
             * @description Shows the "Best Seller" badge on the product card. Set by an admin, not computed from sales.
             * @default false
             * @example true
             */
            isBestSeller: boolean;
            /** @example Classic Cotton Tee */
            name: string;
            /** @example 40 */
            packageHeightMm?: number;
            /** @example 320 */
            packageLengthMm?: number;
            /** @example 240 */
            packageWidthMm?: number;
            /** @example classic-cotton-tee */
            slug?: string;
            /**
             * @default DRAFT
             * @enum {string}
             */
            status: "ACTIVE" | "ARCHIVED" | "DRAFT";
            /** @example 300 */
            weightGrams?: number;
            /**
             * @description Real-life width of the item in millimetres. Admin reference only; does not affect shipping or price.
             * @example 500
             */
            widthMm?: number;
        };
        CreateProductImageDto: {
            /** @example Front view */
            altText?: string;
            /** @example 0 */
            sortOrder?: number;
            /**
             * @description Source URL to import asynchronously
             * @example https://cdn.example.com/img.png
             */
            sourceUrl: string;
            /** @example variant-id */
            variantId?: string;
        };
        CreateProductImageRoleDto: {
            /** @example product-view-id */
            productViewId?: string;
            /**
             * @example THUMBNAIL
             * @enum {string}
             */
            role: "GALLERY" | "THUMBNAIL" | "WORKSHOP_TEMPLATE";
            /** @example 0 */
            sortOrder?: number;
        };
        CreateProductPriceDto: {
            /** @example 15000 */
            amount: number;
            /** @example 20000 */
            compareAt?: number;
            /**
             * @example NGN
             * @enum {string}
             */
            currency: "NGN";
        };
        CreateProductViewDto: {
            /** @example Front */
            displayName: string;
            /** @example false */
            isDefault?: boolean;
            /** @example true */
            isDesignable?: boolean;
            /** @example front */
            key: string;
            /** @example 0 */
            sortOrder?: number;
        };
        CreateRefundDto: {
            /**
             * @description Refund amount in major currency (e.g. NGN)
             * @example 5000
             */
            amount: number;
            /** @description Optional idempotency key so retries reuse the same refund attempt (TTW-013) */
            idempotencyKey?: string;
            /** @description Optional free-text note (not used for eligibility) */
            reason?: string;
            /**
             * @description Stable TTW-041 refund reason code (server policy authority; required)
             * @example DEFECT_OR_NOT_AS_DESCRIBED
             * @enum {string}
             */
            reasonCode: "ADDRESS_FAILURE_PLATFORM" | "ADMIN_GOODWILL" | "CARRIER_LOSS_OR_DAMAGE" | "CHANGE_OF_MIND" | "DEFECT_OR_NOT_AS_DESCRIBED" | "DUPLICATE_OR_PRICING_ERROR" | "LATE_PAYMENT_AFTER_CANCELLATION" | "PRODUCTION_FAILURE";
        };
        CreateShipmentDto: {
            /**
             * @description Carrier vocabulary code (no live carrier adapter in v1)
             * @default MANUAL
             * @enum {string}
             */
            carrierCode: "DHL" | "FEDEX" | "GIG" | "MANUAL" | "NIPOST" | "OTHER" | "UPS";
            /** @description Optional calendar estimated delivery (ISO-8601) */
            estimatedDeliveryAt?: string;
            /** @description Client idempotency key for the READY event */
            idempotencyKey?: string;
            privateNotes?: string;
            serviceCode?: string;
        };
        CreateShippingRateDto: {
            /**
             * @description What the brackets measure. Leave out (or null) for a flat-fee-only rate.
             * @enum {string|null}
             */
            bracketBasis?: "QUANTITY" | "WEIGHT_GRAMS" | null;
            /** @description Brackets in addition to the flat fee. Requires `bracketBasis`; minimums must be unique. */
            brackets?: {
                /**
                 * @description Fee charged from `minValue`
                 * @example 4000
                 */
                fee: number;
                /**
                 * @description Smallest total (grams or items) this bracket applies to, inclusive. Whole number, at least 1.
                 * @example 10
                 */
                minValue: number;
            }[];
            /**
             * @default NGN
             * @enum {string}
             */
            currency: "NGN";
            /** @description ISO date string */
            effectiveFrom?: Record<string, never>;
            /** @description ISO date string */
            effectiveTo?: Record<string, never>;
            /**
             * @description Flat fee amount
             * @example 1500
             */
            flatFee: number;
            /** @default true */
            isActive: boolean;
            /** @example 5 */
            maxDeliveryDays?: Record<string, never>;
            /** @example 2 */
            minDeliveryDays?: Record<string, never>;
            /**
             * @default 100
             * @example 100
             */
            priority: number;
            /** @enum {string} */
            provider?: "INTERNAL";
            /**
             * @description Name of the delivery option customers choose (TTW-153). Saved in capitals; 1 to 30 letters, digits, spaces, "_" or "-".
             * @default STANDARD
             * @example EXPRESS
             */
            serviceLevel: string;
        };
        CreateShippingRuleDto: {
            /**
             * @description ISO 3166-1 alpha-2 country code. Full-width and lower-case letters are folded to upper-case ASCII; a value that is not a real code is refused with 400.
             * @example NG
             */
            countryCode: string;
            /** @default true */
            isActive: boolean;
            /**
             * @description Optional context to disambiguate the rule, such as the parent ADMIN1 code for ADMIN2.
             * @example LA
             */
            matchContext?: Record<string, never>;
            /** @enum {string} */
            matchType: "ADMIN1" | "ADMIN2" | "CITY" | "POSTAL_CODE" | "POSTAL_PREFIX";
            /**
             * @description Canonical match value. For Nigeria ADMIN1 use state code; for ADMIN2 use LGA id or name.
             * @example LA
             */
            matchValue: string;
        };
        CreateShippingZoneAreaDto: {
            /** @description LGA ID for LGA-specific area; omit for state-wide */
            lgaId?: Record<string, never>;
            /**
             * @description State code (e.g. LA for Lagos)
             * @example LA
             */
            stateCode: string;
        };
        CreateShippingZoneDto: {
            /** @default true */
            isActive: boolean;
            /** @example Lagos */
            name: string;
        };
        CreateTemplateEffectDto: {
            /** @enum {string} */
            effectType: "HIDE" | "REPLACE_IMAGE" | "SHOW" | "TINT";
            /**
             * @example {
             *       "opacity": 0.8
             *     }
             */
            meta?: Record<string, never>;
            /** @example option-id */
            optionId: string;
            /** @example option-value-id */
            optionValueId: string;
            /** @example replacement-image-id */
            replacementImageId?: string;
            /** @example template-layer-id */
            templateLayerId: string;
            /** @example #00FF00 */
            tintHex?: string;
        };
        CreateTemplateLayerDto: {
            /** @enum {string} */
            blendMode?: "DARKEN" | "LIGHTEN" | "MULTIPLY" | "NORMAL" | "OVERLAY" | "SCREEN";
            /** @example Base layer */
            displayName?: string;
            /** @example image-id */
            imageId: string;
            /** @example base */
            key: string;
            /**
             * @example BASE
             * @enum {string}
             */
            layerType: "BASE" | "DETAIL" | "HIGHLIGHT" | "MASK_OVERLAY" | "OUTLINE" | "SHADOW";
            /**
             * @example {
             *       "scale": 1
             *     }
             */
            meta?: Record<string, never>;
            /** @example 1 */
            opacity?: number;
            /** @example 0 */
            zIndex?: number;
        };
        CreateVariantPriceDto: {
            /** @example 16000 */
            amount: number;
            /** @example 20000 */
            compareAt?: number;
            /**
             * @example NGN
             * @enum {string}
             */
            currency: "NGN";
        };
        CustomerCampaignListItemDto: {
            /** Format: date-time */
            createdAt: string;
            id: string;
            slug: string;
            status: string;
            title: string;
        };
        CustomerCampaignSummaryDto: {
            currency: string;
            total: number;
            /** @description Sum of the amounts raised, in `currency` */
            totalRaised: number;
        };
        CustomerDesignListItemDto: {
            id: string;
            name: string;
            productId: string;
            /** Format: date-time */
            updatedAt: string;
        };
        CustomerDesignOptionDto: {
            id: string;
            moderationStatus: string;
            name: string;
            productId: string;
        };
        CustomerOrderCampaignAttributionDto: {
            /** @example camp-1 */
            id: string;
            /** @example school-fundraiser */
            slug: string;
            /** @example School Fundraiser */
            title: string;
        };
        CustomerOrderDetailDto: {
            campaign?: {
                /** @example camp-1 */
                id: string;
                /** @example school-fundraiser */
                slug: string;
                /** @example School Fundraiser */
                title: string;
            } | null;
            /** @description Campaign id when this is a fundraiser order */
            campaignId?: Record<string, never> | null;
            cancelledAt?: Record<string, never> | null;
            createdAt: string;
            /** @enum {string} */
            currency: "NGN";
            /** @description Optional note the customer typed at checkout (TTW-197). Plain text: show it as text, never as HTML. */
            customerNote?: string | null;
            /** @example 0 */
            discountAmount: number;
            expiresAt?: Record<string, never> | null;
            /** @example order-1 */
            id: string;
            items: {
                /** @example camp-1 */
                campaignId?: Record<string, never> | null;
                /** @example design-1 */
                designId?: Record<string, never> | null;
                /** @example oi-1 */
                id: string;
                /**
                 * @description Photo of the ordered product in the ordered colour (TTW-306): the ordered variant, else another size of the same colour, else a photo shared by all variants. Read live from the catalogue, not frozen. Null when the product has no photo.
                 * @example https://cdn.example.com/products/tee-black.webp
                 */
                imageUrl?: Record<string, never> | null;
                /** @description True when snapshotSource is BACKFILLED_CURRENT_CATALOG — display may not match what the buyer originally saw. */
                legacySnapshotDisclosure?: boolean;
                /** @example 10000 */
                lineTotal: number;
                optionPresentationSnapshot?: {
                    /** @example Size */
                    option: string;
                    /** @example size */
                    optionCode: string;
                    /** @example Large */
                    value: string;
                    /** @example L */
                    valueCode: string;
                }[] | null;
                /** @example prod-1 */
                productId: string;
                /** @example Classic Tee */
                productNameSnapshot: string;
                /** @example 2 */
                quantity: number;
                /** @enum {string} */
                snapshotSource: "BACKFILLED_CURRENT_CATALOG" | "PURCHASE";
                /** @example 1 */
                snapshotVersion: number;
                /**
                 * @description Unit price charged (major units)
                 * @example 5000
                 */
                unitFinalPrice: number;
                /** @example Small / Red (SKU-1) */
                variantDisplaySnapshot: string;
                /** @example var-1 */
                variantId: string;
            }[];
            /** @description Order-level Paystack reference when set */
            paymentReference?: Record<string, never> | null;
            /** @description True when the server allows starting or continuing payment for this owned order */
            paymentRetryEligible: boolean;
            /** @enum {string} */
            paymentStatus: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
            payments: {
                /** @example 12500 */
                amount: number;
                createdAt: string;
                /** @enum {string} */
                currency: "NGN";
                expiresAt?: Record<string, never> | null;
                /** @example pay-1 */
                id: string;
                /** @description Public-facing provider reference when present */
                providerRef?: Record<string, never> | null;
                /** @enum {string} */
                status: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
            }[];
            /**
             * @description Interim policy / response contract version
             * @example customer-order-detail/v1-interim-2026-08-21
             */
            policyVersion: string;
            /**
             * @description Sum of SUCCEEDED refund amounts (major units)
             * @example 0
             */
            refundedAmountConfirmed: number;
            refunds: {
                /** @example 2500 */
                amount: number;
                createdAt: string;
                /** @enum {string} */
                currency: "NGN";
                /** @example ref-1 */
                id: string;
                reason?: Record<string, never> | null;
                /** @enum {string} */
                status: "FAILED" | "INITIATED" | "NEEDS_ATTENTION" | "PROCESSING" | "SUCCEEDED";
            }[];
            /** @description Server-authoritative cancel/refund/return eligibility (TTW-041). Clients must not invent eligibility. */
            resolution: Record<string, never>;
            /** @description Customer-safe shipment summary + timeline when an active outbound shipment exists (TTW-040) */
            shipment?: {
                /** @example Manual dispatch */
                carrierName: string;
                estimatedDeliveryAt?: Record<string, never> | null;
                events: {
                    customerMessage?: Record<string, never> | null;
                    exceptionCode?: Record<string, never> | null;
                    /** @example evt-1 */
                    id: string;
                    occurredAt: string;
                    /** @enum {string} */
                    type: "CANCELLED" | "CORRECTION" | "DELIVERED" | "DISPATCHED" | "EXCEPTION" | "IN_TRANSIT" | "OUT_FOR_DELIVERY" | "READY";
                }[];
                exceptionCode?: Record<string, never> | null;
                exceptionMessage?: Record<string, never> | null;
                /** @example ship-1 */
                id: string;
                /** @example shipment-lifecycle/v1-interim-2026-08-21 */
                policyVersion: string;
                /** @enum {string} */
                status: "CANCELLED" | "DELIVERED" | "DISPATCHED" | "EXCEPTION" | "IN_TRANSIT" | "OUT_FOR_DELIVERY" | "READY";
                /** @description Present only after dispatch */
                trackingNumber?: Record<string, never> | null;
                trackingUrl?: Record<string, never> | null;
            } | null;
            /**
             * @description Honest absent-state copy when no shipment exists; null when shipment is present
             * @example Shipping updates will appear here when available.
             */
            shipmentPlaceholder?: Record<string, never> | null;
            shipping: {
                city: string;
                /** @example Nigeria */
                country: string;
                /** @description Delivery instructions saved on the order when it was placed (plain text). Not changed by later address edits. */
                instructions?: string | null;
                landmark?: Record<string, never> | null;
                line1: string;
                line2?: Record<string, never> | null;
                phone?: Record<string, never> | null;
                postalCode?: Record<string, never> | null;
                recipientName?: Record<string, never> | null;
                state: string;
            };
            /** @example 2500 */
            shippingFee: number;
            /** @enum {string} */
            status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
            /** @example 10000 */
            subtotalAmount: number;
            /** @example 12500 */
            totalAmount: number;
            updatedAt: string;
            /** @example 750 */
            vatAmount?: Record<string, never> | null;
        };
        CustomerOrderItemDetailDto: {
            /** @example camp-1 */
            campaignId?: Record<string, never> | null;
            /** @example design-1 */
            designId?: Record<string, never> | null;
            /** @example oi-1 */
            id: string;
            /**
             * @description Photo of the ordered product in the ordered colour (TTW-306): the ordered variant, else another size of the same colour, else a photo shared by all variants. Read live from the catalogue, not frozen. Null when the product has no photo.
             * @example https://cdn.example.com/products/tee-black.webp
             */
            imageUrl?: Record<string, never> | null;
            /** @description True when snapshotSource is BACKFILLED_CURRENT_CATALOG — display may not match what the buyer originally saw. */
            legacySnapshotDisclosure?: boolean;
            /** @example 10000 */
            lineTotal: number;
            optionPresentationSnapshot?: {
                /** @example Size */
                option: string;
                /** @example size */
                optionCode: string;
                /** @example Large */
                value: string;
                /** @example L */
                valueCode: string;
            }[] | null;
            /** @example prod-1 */
            productId: string;
            /** @example Classic Tee */
            productNameSnapshot: string;
            /** @example 2 */
            quantity: number;
            /** @enum {string} */
            snapshotSource: "BACKFILLED_CURRENT_CATALOG" | "PURCHASE";
            /** @example 1 */
            snapshotVersion: number;
            /**
             * @description Unit price charged (major units)
             * @example 5000
             */
            unitFinalPrice: number;
            /** @example Small / Red (SKU-1) */
            variantDisplaySnapshot: string;
            /** @example var-1 */
            variantId: string;
        };
        CustomerOrderListItemDto: {
            /** Format: date-time */
            createdAt: string;
            currency: string;
            /** Format: date-time */
            expiresAt?: string | null;
            id: string;
            /** @description Items with name and variant snapshots, unit price and photo */
            items: {
                [key: string]: unknown;
            }[];
            paymentStatus: string;
            status: string;
            totalAmount: number;
        };
        CustomerOrderOptionPresentationDto: {
            /** @example Size */
            option: string;
            /** @example size */
            optionCode: string;
            /** @example Large */
            value: string;
            /** @example L */
            valueCode: string;
        };
        CustomerOrderPaymentSummaryDto: {
            /** @example 12500 */
            amount: number;
            createdAt: string;
            /** @enum {string} */
            currency: "NGN";
            expiresAt?: Record<string, never> | null;
            /** @example pay-1 */
            id: string;
            /** @description Public-facing provider reference when present */
            providerRef?: Record<string, never> | null;
            /** @enum {string} */
            status: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
        };
        CustomerOrderRefundSummaryDto: {
            /** @example 2500 */
            amount: number;
            createdAt: string;
            /** @enum {string} */
            currency: "NGN";
            /** @example ref-1 */
            id: string;
            reason?: Record<string, never> | null;
            /** @enum {string} */
            status: "FAILED" | "INITIATED" | "NEEDS_ATTENTION" | "PROCESSING" | "SUCCEEDED";
        };
        CustomerOrderShippingSnapshotDto: {
            city: string;
            /** @example Nigeria */
            country: string;
            /** @description Delivery instructions saved on the order when it was placed (plain text). Not changed by later address edits. */
            instructions?: string | null;
            landmark?: Record<string, never> | null;
            line1: string;
            line2?: Record<string, never> | null;
            phone?: Record<string, never> | null;
            postalCode?: Record<string, never> | null;
            recipientName?: Record<string, never> | null;
            state: string;
        };
        CustomerOrderSummaryDto: {
            deliveredCount: number;
            latestPlaced?: {
                /** Format: date-time */
                createdAt: string;
                currency: string;
                /** Format: date-time */
                expiresAt?: string | null;
                id: string;
                /** @description Items with name and variant snapshots, unit price and photo */
                items: {
                    [key: string]: unknown;
                }[];
                paymentStatus: string;
                status: string;
                totalAmount: number;
            } | null;
            pendingCount: number;
            /** @description Paid, in progress, shipped or delivered orders */
            placedCount: number;
        };
        CustomerShipmentEventDto: {
            customerMessage?: Record<string, never> | null;
            exceptionCode?: Record<string, never> | null;
            /** @example evt-1 */
            id: string;
            occurredAt: string;
            /** @enum {string} */
            type: "CANCELLED" | "CORRECTION" | "DELIVERED" | "DISPATCHED" | "EXCEPTION" | "IN_TRANSIT" | "OUT_FOR_DELIVERY" | "READY";
        };
        CustomerShipmentSummaryDto: {
            /** @example Manual dispatch */
            carrierName: string;
            estimatedDeliveryAt?: Record<string, never> | null;
            events: {
                customerMessage?: Record<string, never> | null;
                exceptionCode?: Record<string, never> | null;
                /** @example evt-1 */
                id: string;
                occurredAt: string;
                /** @enum {string} */
                type: "CANCELLED" | "CORRECTION" | "DELIVERED" | "DISPATCHED" | "EXCEPTION" | "IN_TRANSIT" | "OUT_FOR_DELIVERY" | "READY";
            }[];
            exceptionCode?: Record<string, never> | null;
            exceptionMessage?: Record<string, never> | null;
            /** @example ship-1 */
            id: string;
            /** @example shipment-lifecycle/v1-interim-2026-08-21 */
            policyVersion: string;
            /** @enum {string} */
            status: "CANCELLED" | "DELIVERED" | "DISPATCHED" | "EXCEPTION" | "IN_TRANSIT" | "OUT_FOR_DELIVERY" | "READY";
            /** @description Present only after dispatch */
            trackingNumber?: Record<string, never> | null;
            trackingUrl?: Record<string, never> | null;
        };
        DeadLetterAcknowledgeDto: {
            note?: string;
        };
        DeadLetterBulkReplayDto: {
            ids: string[];
            /** @description Operator reason recorded on acknowledgement. */
            reason: string;
        };
        DeadLetterReplayDto: {
            /** @description Operator reason recorded on acknowledgement. */
            reason: string;
        };
        DeleteUserDto: {
            reason: string;
        };
        DeleteUserResultDto: {
            deleted: boolean;
            /**
             * Format: date-time
             * @description Until then the account can be restored; after it is erased
             */
            purgeAfter: string;
        };
        DeletedUserDto: {
            /** @description Why the last scheduled erasure did not finish: OPEN_BUSINESS, LEGAL_HOLD or ERASURE_FAILED */
            blockedReason: string | null;
            /** Format: date-time */
            deletedAt: string;
            email: string;
            firstName: string;
            id: string;
            lastName: string;
            previousStatus: "ACTIVE" | "DELETED" | "SUSPENDED";
            /** Format: date-time */
            purgeAfter: string;
            /** @description False once the purge date has passed */
            restorable: boolean;
            role: "ADMIN" | "CUSTOMER" | "ORGANIZER";
        };
        DeletedUsersPageDto: {
            items: {
                /** @description Why the last scheduled erasure did not finish: OPEN_BUSINESS, LEGAL_HOLD or ERASURE_FAILED */
                blockedReason: string | null;
                /** Format: date-time */
                deletedAt: string;
                email: string;
                firstName: string;
                id: string;
                lastName: string;
                previousStatus: "ACTIVE" | "DELETED" | "SUSPENDED";
                /** Format: date-time */
                purgeAfter: string;
                /** @description False once the purge date has passed */
                restorable: boolean;
                role: "ADMIN" | "CUSTOMER" | "ORGANIZER";
            }[];
            limit: number;
            page: number;
            total: number;
            totalPages: number;
        };
        DesignModerationActionDto: {
            /**
             * @description Optional admin notes stored alongside the moderation decision (internal only). Omit to keep the notes already stored; send null to clear them.
             * @example Contains prohibited text in front-view layer
             */
            notes?: string | null;
            /**
             * @description Reason shown to the owner of the design in the rejection e-mail. Required when status is REJECTED, refused otherwise. Never put internal remarks here: they go in `notes`. Refused (400) when it contains scores or category labels. Line breaks become spaces.
             * @example The logo on the front belongs to another brand.
             */
            reasonForOwner?: string;
            /**
             * @description Moderation outcome (APPROVED, REJECTED, or FLAGGED)
             * @enum {string}
             */
            status: "APPROVED" | "FLAGGED" | "REJECTED";
        };
        EnableVariantsDto: {
            /** @description Set to true to also enable variants that have no own price (they would sell at the base price) or no tracked stock row (unlimited stock). Without it, the request is refused with 409 VARIANTS_NOT_READY and nothing is written. */
            acknowledgeUnpriced?: boolean;
            /** @description Variants to enable. Each must belong to the product, be unavailable, have no order or stock history and still have option rows. */
            variantIds: string[];
        };
        ExtendCampaignDto: {
            /**
             * @description New end date (ISO 8601). It must be in the future and later than the current end date.
             * @example 2027-03-31T23:59:59.000Z
             */
            endDate: string;
        };
        ForgotPasswordDto: {
            /** @example user@example.com */
            email: string;
        };
        FrozenCampaignDto: {
            /** Format: date-time */
            endDate: string | null;
            id: string;
            /** @description False once the end date has passed */
            resumable: boolean;
            status: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
            title: string;
        };
        FrozenRecordsDto: {
            campaigns: {
                /** Format: date-time */
                endDate: string | null;
                id: string;
                /** @description False once the end date has passed */
                resumable: boolean;
                status: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
                title: string;
            }[];
            orders: {
                id: string;
                /** @enum {string} */
                relation: "CAMPAIGN" | "PURCHASE";
                status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                /** @description Decimal amount in NGN */
                totalAmount: string;
            }[];
            payouts: {
                /** @description Decimal amount in NGN */
                amount: string;
                campaignTitle: string;
                id: string;
                /**
                 * @description SENT: already with Paystack, cannot be recalled
                 * @enum {string}
                 */
                state: "AWAITING_APPROVAL" | "NOT_SENT" | "SENT";
                status: "APPROVED" | "CANCELLED" | "DRAFT" | "FAILED" | "INITIATED" | "PENDING_APPROVAL" | "PROCESSING" | "QUEUED" | "REVERSED" | "SUCCEEDED";
            }[];
        };
        GeoLgaResponseDto: {
            /**
             * @description True when an active shipping zone with an active rate delivers to this LGA, or to its whole state (TTW-301).
             * @example true
             */
            deliverable: boolean;
            /** @description LGA id to send as `lgaId` on an address */
            id: string;
            /** @example Ikeja */
            name: string;
        };
        GeoStateResponseDto: {
            /**
             * @description State code used in addresses
             * @example LA
             */
            code: string;
            /**
             * @description True when an active shipping zone with an active rate delivers to this state, or to one of its LGAs (TTW-301). Zones that depend on the city or the postal code are not counted: the quote stays the authority.
             * @example true
             */
            deliverable: boolean;
            /** @example Lagos */
            name: string;
        };
        GrantMarketingConsentDto: {
            /** @enum {string} */
            channel: "EMAIL" | "SMS";
        };
        InitiatePaymentDto: {
            /**
             * @description Customer email for Paystack (defaults to user email if omitted)
             * @example customer@example.com
             */
            customerEmail?: string;
        };
        InitiatePaymentResponseDto: {
            /**
             * @description Paystack access_code for the same checkout session
             * @example access_xxx
             */
            accessCode: string;
            /**
             * @description created = new provider session after reserve; reused = returned an existing INITIATED session; reconciled = recovered a lost PENDING response via same-ref initialize
             * @enum {string}
             */
            attemptOutcome: "created" | "reconciled" | "reused";
            /**
             * @description Paystack authorization URL for redirect checkout
             * @example https://checkout.paystack.com/xxx
             */
            authorizationUrl: string;
            /**
             * @description Stable payment attempt / Paystack transaction reference
             * @example ord-clxyz-ab12cd
             */
            reference: string;
        };
        InitiatePayoutDto: {
            /** @example 5000 */
            amount: number;
            reason?: string;
        };
        LoginDto: {
            /** @example user@example.com */
            email: string;
            /** @example password123 */
            password: string;
        };
        ModerationActionDto: {
            /**
             * @description Optional admin notes stored alongside the moderation decision (internal only). Omit to keep the notes already stored; send null to clear them.
             * @example Contains prohibited text in front-view layer
             */
            notes?: string | null;
            /**
             * @description Moderation outcome (APPROVED, REJECTED, or FLAGGED)
             * @enum {string}
             */
            status: "APPROVED" | "FLAGGED" | "REJECTED";
        };
        /** @enum {string} */
        ModerationAppealStatus: "ESCALATED" | "OVERTURNED" | "PENDING" | "UPHELD" | "WITHDRAWN";
        /** @enum {string} */
        ModerationStatus: "APPROVED" | "FLAGGED" | "PENDING" | "REJECTED";
        NotificationPreferenceItemDto: {
            /** @enum {string} */
            category: "MARKETING" | "ORGANISER_OPERATIONAL" | "SECURITY" | "TRANSACTIONAL";
            /** @enum {string} */
            channel: "EMAIL" | "SMS";
            enabled: boolean;
        };
        NotificationUnsubscribeDto: {
            /** @description Signed unsubscribe token from email footer (HMAC, scoped, expiring). */
            token: string;
        };
        OptionValueUpchargeResponseDto: {
            /**
             * @description Decimal string with 2 places
             * @example 500.00
             */
            amount: string;
            /**
             * @example NGN
             * @enum {string}
             */
            currency: "NGN";
            /** @description Option the value belongs to */
            optionId: string;
            /** @description Option value the upcharge applies to */
            valueId: string;
        };
        /** @enum {string} */
        OrderStatus: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
        /** @enum {string} */
        OrganizerApplicationStatus: "APPROVED" | "PENDING" | "REJECTED" | "WITHDRAWN";
        /** @enum {string} */
        PaymentStatus: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
        /** @enum {string} */
        PayoutMode: "AUTO_APPROVAL_REQUIRED" | "AUTO_EXECUTE" | "MANUAL";
        /** @enum {string} */
        PayoutRunStatus: "APPROVED" | "CANCELLED" | "COMPLETED" | "DRAFT" | "EXECUTING" | "PENDING_APPROVAL";
        /** @enum {string} */
        PayoutStatus: "APPROVED" | "CANCELLED" | "DRAFT" | "FAILED" | "INITIATED" | "PENDING_APPROVAL" | "PROCESSING" | "QUEUED" | "REVERSED" | "SUCCEEDED";
        PrivacyReauthDto: {
            password: string;
        };
        ProductLikeStateDto: {
            /** @description Number of users who like the product */
            likeCount: number;
            /** @description Whether the signed-in user likes the product */
            likedByMe: boolean;
            /** @description Product ID */
            productId: string;
        };
        /** @enum {string} */
        ProductStatus: "ACTIVE" | "ARCHIVED" | "DRAFT";
        ProductSurchargesResponseDto: {
            optionValueUpcharges: {
                /**
                 * @description Decimal string with 2 places
                 * @example 500.00
                 */
                amount: string;
                /**
                 * @example NGN
                 * @enum {string}
                 */
                currency: "NGN";
                /** @description Option the value belongs to */
                optionId: string;
                /** @description Option value the upcharge applies to */
                valueId: string;
            }[];
            /** @description Product-level surcharges only. Variant-level overrides are not editable here. */
            viewSurcharges: {
                /**
                 * @description Decimal string with 2 places
                 * @example 1000.00
                 */
                amount: string;
                /**
                 * @example NGN
                 * @enum {string}
                 */
                currency: "NGN";
                /** @description Product view (front, back, ...) it applies to */
                viewId: string;
            }[];
        };
        PublicCampaignDesignDto: {
            /** @example design-1 */
            id: string;
            /** @example School crest */
            name: string;
            thumbnailUrl?: Record<string, never> | null;
        };
        PublicCampaignOfferDto: {
            /**
             * @description Campaign base price in integer minor units (before upcharges)
             * @example 500000
             */
            baseAmountMinor: number;
            /** @example cp-1 */
            campaignProductId: string;
            /** @example NGN */
            currency: string;
            design: {
                /** @example design-1 */
                id: string;
                /** @example School crest */
                name: string;
                thumbnailUrl?: Record<string, never> | null;
            };
            options: {
                /** @example color */
                code: string;
                /** @example opt-1 */
                id: string;
                /** @example Color */
                name: string;
                /** @example 0 */
                sortOrder: number;
                values: {
                    /** @example Black */
                    displayName: string;
                    /** @example ov-1 */
                    id: string;
                    /** @description Safe display metadata only (e.g. { hex: "#000000" }) */
                    metadata?: Record<string, never> | null;
                    /** @example 0 */
                    sortOrder: number;
                    /** @example BLACK */
                    valueCode: string;
                }[];
            }[];
            /**
             * @description before discounts, shipping and VAT
             * @example before discounts, shipping and VAT
             */
            priceDisclosure: string;
            product: {
                description?: Record<string, never> | null;
                /** @example prod-1 */
                id: string;
                /** @example Classic Tee */
                name: string;
                /** @example classic-tee */
                slug: string;
            };
            /** @example prod-1 */
            productId: string;
            variants: {
                /** @description Whether the variant is currently selectable. Never includes exact stock counts. */
                available: boolean;
                /** @example NGN */
                currency: string;
                /** @example var-1 */
                id: string;
                /**
                 * @description Value codes aligned with optionValueIds
                 * @example [
                 *       "BLACK",
                 *       "L"
                 *     ]
                 */
                optionValueCodes: string[];
                /**
                 * @description ProductOptionValue ids that define this variant
                 * @example [
                 *       "ov-1",
                 *       "ov-2"
                 *     ]
                 */
                optionValueIds: string[];
                /**
                 * @description Display unit price in integer minor units (campaign base + option upcharges)
                 * @example 550000
                 */
                unitAmountMinor: number;
            }[];
        };
        PublicCampaignOptionDto: {
            /** @example color */
            code: string;
            /** @example opt-1 */
            id: string;
            /** @example Color */
            name: string;
            /** @example 0 */
            sortOrder: number;
            values: {
                /** @example Black */
                displayName: string;
                /** @example ov-1 */
                id: string;
                /** @description Safe display metadata only (e.g. { hex: "#000000" }) */
                metadata?: Record<string, never> | null;
                /** @example 0 */
                sortOrder: number;
                /** @example BLACK */
                valueCode: string;
            }[];
        };
        PublicCampaignOptionValueDto: {
            /** @example Black */
            displayName: string;
            /** @example ov-1 */
            id: string;
            /** @description Safe display metadata only (e.g. { hex: "#000000" }) */
            metadata?: Record<string, never> | null;
            /** @example 0 */
            sortOrder: number;
            /** @example BLACK */
            valueCode: string;
        };
        PublicCampaignProductSummaryDto: {
            description?: Record<string, never> | null;
            /** @example prod-1 */
            id: string;
            /** @example Classic Tee */
            name: string;
            /** @example classic-tee */
            slug: string;
        };
        PublicCampaignVariantOfferDto: {
            /** @description Whether the variant is currently selectable. Never includes exact stock counts. */
            available: boolean;
            /** @example NGN */
            currency: string;
            /** @example var-1 */
            id: string;
            /**
             * @description Value codes aligned with optionValueIds
             * @example [
             *       "BLACK",
             *       "L"
             *     ]
             */
            optionValueCodes: string[];
            /**
             * @description ProductOptionValue ids that define this variant
             * @example [
             *       "ov-1",
             *       "ov-2"
             *     ]
             */
            optionValueIds: string[];
            /**
             * @description Display unit price in integer minor units (campaign base + option upcharges)
             * @example 550000
             */
            unitAmountMinor: number;
        };
        PublicFundraiserOrganizerDto: {
            firstName?: Record<string, never> | null;
            lastName?: Record<string, never> | null;
        };
        PublicFundraiserPerformanceDto: {
            /** @example NGN */
            currency: string;
            /** @example 120000 */
            currentAmount: number;
            /** @example 500000 */
            goalAmount?: Record<string, never> | null;
        };
        PublicFundraiserResponseDto: {
            /** @example NGN */
            currency: string;
            /** @example 120000 */
            currentAmount: number;
            description?: Record<string, never> | null;
            /** Format: date-time */
            endDate?: string | null;
            goalAmount?: Record<string, never> | null;
            /** @example camp-1 */
            id: string;
            /**
             * @description Versioned offer/disclosure policy identifier
             * @example public-campaign-offer/v1-interim-2026-08-21
             */
            offerPolicyVersion: string;
            organizer?: {
                firstName?: Record<string, never> | null;
                lastName?: Record<string, never> | null;
            } | null;
            /** @description Number of paid orders. Only set once the campaign has ended (archive summary); null while it is live. */
            paidOrderCount?: number | null;
            performance: {
                /** @example NGN */
                currency: string;
                /** @example 120000 */
                currentAmount: number;
                /** @example 500000 */
                goalAmount?: Record<string, never> | null;
            };
            /** @description Sellable campaign product offers only */
            products: {
                /**
                 * @description Campaign base price in integer minor units (before upcharges)
                 * @example 500000
                 */
                baseAmountMinor: number;
                /** @example cp-1 */
                campaignProductId: string;
                /** @example NGN */
                currency: string;
                design: {
                    /** @example design-1 */
                    id: string;
                    /** @example School crest */
                    name: string;
                    thumbnailUrl?: Record<string, never> | null;
                };
                options: {
                    /** @example color */
                    code: string;
                    /** @example opt-1 */
                    id: string;
                    /** @example Color */
                    name: string;
                    /** @example 0 */
                    sortOrder: number;
                    values: {
                        /** @example Black */
                        displayName: string;
                        /** @example ov-1 */
                        id: string;
                        /** @description Safe display metadata only (e.g. { hex: "#000000" }) */
                        metadata?: Record<string, never> | null;
                        /** @example 0 */
                        sortOrder: number;
                        /** @example BLACK */
                        valueCode: string;
                    }[];
                }[];
                /**
                 * @description before discounts, shipping and VAT
                 * @example before discounts, shipping and VAT
                 */
                priceDisclosure: string;
                product: {
                    description?: Record<string, never> | null;
                    /** @example prod-1 */
                    id: string;
                    /** @example Classic Tee */
                    name: string;
                    /** @example classic-tee */
                    slug: string;
                };
                /** @example prod-1 */
                productId: string;
                variants: {
                    /** @description Whether the variant is currently selectable. Never includes exact stock counts. */
                    available: boolean;
                    /** @example NGN */
                    currency: string;
                    /** @example var-1 */
                    id: string;
                    /**
                     * @description Value codes aligned with optionValueIds
                     * @example [
                     *       "BLACK",
                     *       "L"
                     *     ]
                     */
                    optionValueCodes: string[];
                    /**
                     * @description ProductOptionValue ids that define this variant
                     * @example [
                     *       "ov-1",
                     *       "ov-2"
                     *     ]
                     */
                    optionValueIds: string[];
                    /**
                     * @description Display unit price in integer minor units (campaign base + option upcharges)
                     * @example 550000
                     */
                    unitAmountMinor: number;
                }[];
            }[];
            /** @example school-fundraiser */
            slug: string;
            /** Format: date-time */
            startDate?: string | null;
            /** @example ACTIVE */
            status: string;
            story?: Record<string, never> | null;
            /** @example School Fundraiser */
            title: string;
        };
        PublicFundraiserSitemapItemDto: {
            /** @example school-fundraiser */
            slug: string;
            /** @example 2026-08-22T12:00:00.000Z */
            updatedAt: string;
        };
        PublicFundraiserSitemapResponseDto: {
            items: {
                /** @example school-fundraiser */
                slug: string;
                /** @example 2026-08-22T12:00:00.000Z */
                updatedAt: string;
            }[];
        };
        QuoteItemDto: {
            /** @example campaign-1 */
            campaignId?: string;
            /** @example design-1 */
            designId?: string;
            /** @example 2 */
            quantity: number;
            /** @example var-1 */
            variantId: string;
        };
        QuoteRequestDto: {
            /**
             * @description Discount code (TTW-096). A discount that has a code applies only when its code is sent. Case and surrounding spaces are ignored. Refused with `DISCOUNT_CODE_INVALID`, `DISCOUNT_MINIMUM_NOT_MET` or `DISCOUNT_EXHAUSTED` when it cannot apply.
             * @example SAVE10
             */
            discountCode?: string;
            items: {
                /** @example campaign-1 */
                campaignId?: string;
                /** @example design-1 */
                designId?: string;
                /** @example 2 */
                quantity: number;
                /** @example var-1 */
                variantId: string;
            }[];
            /**
             * @description Delivery option the customer chose, among the `shippingOptions` of a quote. Left out: STANDARD when the zone offers it, else its cheapest option. Refused with 409 SHIPPING_SERVICE_LEVEL_NOT_OFFERED when the zone does not offer it.
             * @example EXPRESS
             */
            serviceLevel?: string;
            /**
             * @description Address ID for shipping zone lookup
             * @example addr-1
             */
            shippingAddressId: string;
        };
        QuoteResponseDto: {
            /**
             * @description Every discount applied (TTW-096), in cascade order (variant, product, order), with the amount each took off. Empty when none applied.
             * @example [
             *       {
             *         "amountApplied": 500,
             *         "discountId": "clx0discount"
             *       }
             *     ]
             */
            appliedDiscounts: {
                amountApplied: number;
                discountId: string;
            }[];
            /** @example NGN */
            currency: string;
            /** @example 0 */
            discountAmount: number;
            /** @description One entry per quoted line, with the server unit price and the line total. */
            items: {
                [key: string]: unknown;
            }[];
            /** @description How the selected delivery option was priced (rate, bracket, destination); frozen on the order. */
            shippingBreakdown: {
                [key: string]: unknown;
            } | null;
            /**
             * @description Delivery fee of the selected delivery option.
             * @example 1500
             */
            shippingFee: number;
            /** @description Every delivery option of the zone, one per service level (TTW-153). */
            shippingOptions: {
                /** @example NGN */
                currency: string;
                /**
                 * @description Delivery fee of this option, in the quote currency.
                 * @example 4000
                 */
                fee: number;
                /** @description True for the option the totals of this quote are computed with. */
                isSelected: boolean;
                /** @example 2 */
                maxDeliveryDays: number | null;
                /** @example 1 */
                minDeliveryDays: number | null;
                /**
                 * @description Service level name, in capitals. Send it as `serviceLevel` to choose this option.
                 * @example EXPRESS
                 */
                serviceLevel: string;
            }[];
            /** @example 5000 */
            subtotalAmount: number;
            /** @example 6500 */
            totalAmount: number;
            /** @example 0 */
            vatAmount: number;
        };
        /** @enum {string} */
        RefundStatus: "FAILED" | "INITIATED" | "NEEDS_ATTENTION" | "PROCESSING" | "SUCCEEDED";
        RegisterDto: {
            /** @example user@example.com */
            email: string;
            /** @example John */
            firstName: string;
            /** @example Doe */
            lastName: string;
            /** @example password123 */
            password: string;
            /** @example +2348012345678 */
            phone?: string;
        };
        RegisterStartDto: {
            /** @example user@example.com */
            email: string;
            /** @example John */
            firstName: string;
            /** @example Doe */
            lastName: string;
            /** @example password123 */
            password: string;
            /** @example +2348012345678 */
            phone?: string;
        };
        ReinstateUserDto: {
            /** @description Paused campaigns to restart. Needs `campaigns.review`. */
            campaignIds?: string[];
            /** @description Frozen orders to release */
            orderIds?: string[];
            reason: string;
        };
        RejectCampaignDto: {
            /**
             * @description Internal admin notes (not shown to organiser)
             * @example Flagged for misleading charity claims
             */
            notes?: string;
            /**
             * @description Reason shown to the organiser explaining why their campaign was rejected
             * @example Campaign description contains prohibited content. Please revise and resubmit.
             */
            rejectionReason: string;
        };
        RejectOrganizerApplicationDto: {
            /** @description Customer-safe rejection reason (no internal notes) */
            customerVisibleReason: string;
            internalNotes?: string;
        };
        ReleaseFailureDto: {
            id: string;
            message: string;
        };
        ReleaseFrozenDto: {
            /** @description Paused campaigns to restart. Needs `campaigns.review`. */
            campaignIds?: string[];
            /** @description Frozen orders to release */
            orderIds?: string[];
        };
        ReleaseResultDto: {
            failed: {
                id: string;
                message: string;
            }[];
            overview: {
                /** @description Campaigns in review, active or paused */
                campaigns: {
                    /** Format: date-time */
                    endDate: string | null;
                    id: string;
                    status: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
                    title: string;
                }[];
                /** @description Why an organiser cannot be turned back into a customer (empty when nothing is open) */
                demotionBlockers: string[];
                frozen: {
                    campaigns: {
                        /** Format: date-time */
                        endDate: string | null;
                        id: string;
                        /** @description False once the end date has passed */
                        resumable: boolean;
                        status: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
                        title: string;
                    }[];
                    orders: {
                        id: string;
                        /** @enum {string} */
                        relation: "CAMPAIGN" | "PURCHASE";
                        status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                        /** @description Decimal amount in NGN */
                        totalAmount: string;
                    }[];
                    payouts: {
                        /** @description Decimal amount in NGN */
                        amount: string;
                        campaignTitle: string;
                        id: string;
                        /**
                         * @description SENT: already with Paystack, cannot be recalled
                         * @enum {string}
                         */
                        state: "AWAITING_APPROVAL" | "NOT_SENT" | "SENT";
                        status: "APPROVED" | "CANCELLED" | "DRAFT" | "FAILED" | "INITIATED" | "PENDING_APPROVAL" | "PROCESSING" | "QUEUED" | "REVERSED" | "SUCCEEDED";
                    }[];
                };
                /** @description Paid orders with no parcel on its way yet */
                orders: {
                    id: string;
                    /** @enum {string} */
                    relation: "CAMPAIGN" | "PURCHASE";
                    status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                    /** @description Decimal amount in NGN */
                    totalAmount: string;
                }[];
                payouts: {
                    /** @description Decimal amount in NGN */
                    amount: string;
                    campaignTitle: string;
                    id: string;
                    /**
                     * @description SENT: already with Paystack, cannot be recalled
                     * @enum {string}
                     */
                    state: "AWAITING_APPROVAL" | "NOT_SENT" | "SENT";
                    status: "APPROVED" | "CANCELLED" | "DRAFT" | "FAILED" | "INITIATED" | "PENDING_APPROVAL" | "PROCESSING" | "QUEUED" | "REVERSED" | "SUCCEEDED";
                }[];
                suspension: {
                    id: string;
                    orderPolicy: "DELIVER" | "FREEZE";
                    reason: string;
                    /** Format: date-time */
                    suspendedAt: string;
                } | null;
                unpaidOrderCount: number;
            };
            /** @description Restarted campaign ids */
            resumed: string[];
        };
        RemoveCampaignOfferDto: {
            /**
             * @description Expected draftRevision; stale values yield 409 CAMPAIGN_STALE_REVISION
             * @example 1
             */
            expectedRevision: number;
        };
        RequestManualAdjustmentDto: {
            /**
             * @description Payout amount (NGN)
             * @example 5000
             */
            amount: number;
            /**
             * @description Required reason for off-ledger payout
             * @example Goodwill adjustment per organizer request
             */
            reason: string;
        };
        ResendSignupCodeDto: {
            /** @example aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa */
            signupToken: string;
        };
        ResendVerificationDto: {
            /** @example user@example.com */
            email: string;
        };
        ResetPasswordDto: {
            /** @example NewPassword123! */
            newPassword: string;
            /** @description Token from password reset email link */
            token: string;
        };
        ResolveAppealDto: {
            /** @description Optional customer-safe explanation override */
            customerExplanation?: string;
            /** @description Reviewer reason, required (TTW-392). Internal: not returned to owners */
            notes: string;
            /** @enum {string} */
            resolution: "OVERTURNED" | "UPHELD";
            /**
             * @description When OVERTURNED, optional new outcome (defaults to APPROVED)
             * @enum {string}
             */
            status?: "APPROVED" | "FLAGGED" | "REJECTED";
        };
        RestoreUserResultDto: {
            restored: boolean;
            status: "ACTIVE" | "DELETED" | "SUSPENDED";
        };
        SetSurchargeDto: {
            /**
             * @description Extra amount in the currency of the route, at most 2 decimals. Use DELETE to remove the surcharge.
             * @example 500
             */
            amount: number;
        };
        ShippingOptionDto: {
            /** @example NGN */
            currency: string;
            /**
             * @description Delivery fee of this option, in the quote currency.
             * @example 4000
             */
            fee: number;
            /** @description True for the option the totals of this quote are computed with. */
            isSelected: boolean;
            /** @example 2 */
            maxDeliveryDays: number | null;
            /** @example 1 */
            minDeliveryDays: number | null;
            /**
             * @description Service level name, in capitals. Send it as `serviceLevel` to choose this option.
             * @example EXPRESS
             */
            serviceLevel: string;
        };
        ShippingRateBracketDto: {
            /**
             * @description Fee charged from `minValue`
             * @example 4000
             */
            fee: number;
            /**
             * @description Smallest total (grams or items) this bracket applies to, inclusive. Whole number, at least 1.
             * @example 10
             */
            minValue: number;
        };
        SubmitOrganizerApplicationDto: {
            intendedUse: string;
            organisationName: string;
            /** @description ISO timestamp when the applicant accepted terms */
            termsAcceptedAt: string;
            /** @example organiser-terms/v1-interim-2026-08-21 */
            termsVersion: string;
        };
        SuspendUserDto: {
            /** @description What happens to already paid, unshipped orders: DELIVER keeps them going, FREEZE stops preparation and shipping. */
            orderPolicy: "DELIVER" | "FREEZE";
            reason: string;
        };
        SuspensionCampaignDto: {
            /** Format: date-time */
            endDate: string | null;
            id: string;
            status: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
            title: string;
        };
        SuspensionOrderDto: {
            id: string;
            /** @enum {string} */
            relation: "CAMPAIGN" | "PURCHASE";
            status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
            /** @description Decimal amount in NGN */
            totalAmount: string;
        };
        /** @enum {string} */
        SuspensionOrderPolicy: "DELIVER" | "FREEZE";
        SuspensionOverviewDto: {
            /** @description Campaigns in review, active or paused */
            campaigns: {
                /** Format: date-time */
                endDate: string | null;
                id: string;
                status: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
                title: string;
            }[];
            /** @description Why an organiser cannot be turned back into a customer (empty when nothing is open) */
            demotionBlockers: string[];
            frozen: {
                campaigns: {
                    /** Format: date-time */
                    endDate: string | null;
                    id: string;
                    /** @description False once the end date has passed */
                    resumable: boolean;
                    status: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
                    title: string;
                }[];
                orders: {
                    id: string;
                    /** @enum {string} */
                    relation: "CAMPAIGN" | "PURCHASE";
                    status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                    /** @description Decimal amount in NGN */
                    totalAmount: string;
                }[];
                payouts: {
                    /** @description Decimal amount in NGN */
                    amount: string;
                    campaignTitle: string;
                    id: string;
                    /**
                     * @description SENT: already with Paystack, cannot be recalled
                     * @enum {string}
                     */
                    state: "AWAITING_APPROVAL" | "NOT_SENT" | "SENT";
                    status: "APPROVED" | "CANCELLED" | "DRAFT" | "FAILED" | "INITIATED" | "PENDING_APPROVAL" | "PROCESSING" | "QUEUED" | "REVERSED" | "SUCCEEDED";
                }[];
            };
            /** @description Paid orders with no parcel on its way yet */
            orders: {
                id: string;
                /** @enum {string} */
                relation: "CAMPAIGN" | "PURCHASE";
                status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                /** @description Decimal amount in NGN */
                totalAmount: string;
            }[];
            payouts: {
                /** @description Decimal amount in NGN */
                amount: string;
                campaignTitle: string;
                id: string;
                /**
                 * @description SENT: already with Paystack, cannot be recalled
                 * @enum {string}
                 */
                state: "AWAITING_APPROVAL" | "NOT_SENT" | "SENT";
                status: "APPROVED" | "CANCELLED" | "DRAFT" | "FAILED" | "INITIATED" | "PENDING_APPROVAL" | "PROCESSING" | "QUEUED" | "REVERSED" | "SUCCEEDED";
            }[];
            suspension: {
                id: string;
                orderPolicy: "DELIVER" | "FREEZE";
                reason: string;
                /** Format: date-time */
                suspendedAt: string;
            } | null;
            unpaidOrderCount: number;
        };
        SuspensionPayoutDto: {
            /** @description Decimal amount in NGN */
            amount: string;
            campaignTitle: string;
            id: string;
            /**
             * @description SENT: already with Paystack, cannot be recalled
             * @enum {string}
             */
            state: "AWAITING_APPROVAL" | "NOT_SENT" | "SENT";
            status: "APPROVED" | "CANCELLED" | "DRAFT" | "FAILED" | "INITIATED" | "PENDING_APPROVAL" | "PROCESSING" | "QUEUED" | "REVERSED" | "SUCCEEDED";
        };
        SuspensionSummaryDto: {
            id: string;
            orderPolicy: "DELIVER" | "FREEZE";
            reason: string;
            /** Format: date-time */
            suspendedAt: string;
        };
        UpdateAddressDto: {
            /** @example 123 Main Street */
            addressLine1?: string;
            /** @example Apt 4B */
            addressLine2?: string;
            /** @example Lagos */
            administrativeAreaLevel1?: string;
            /** @example Ikeja */
            administrativeAreaLevel2?: string;
            /** @example Lagos */
            city?: string;
            /** @example Nigeria */
            country?: string;
            /**
             * @description ISO 3166-1 alpha-2 country code. Full-width and lower-case letters are folded to upper-case ASCII (for example NG); anything that is not a real code is refused with 400.
             * @example NG
             */
            countryCode?: string;
            /** @example Victoria Island */
            dependentLocality?: string;
            /** @example 12 Broad Street, Lagos, Nigeria */
            formattedAddress?: string;
            /** @example ChIJrTLr-GyuEmsRBfy61i59si0 */
            googlePlaceId?: string;
            /**
             * @description Plain-text delivery instructions (at most 500 characters). Send null to remove saved instructions.
             * @example Leave at gate
             */
            instructions?: string | null;
            /** @example false */
            isDefault?: boolean;
            /** @example Near the roundabout */
            landmark?: string;
            /** @example 6.5244 */
            latitude?: number;
            /**
             * @description LGA id. Omit to keep the saved LGA; send null to remove it (the state is not changed). Only used for Nigerian addresses: for any other country it is ignored and stored as null.
             * @example cme4abcd1234
             */
            lgaId?: string | null;
            /** @example Lagos */
            locality?: string;
            /** @example 3.3792 */
            longitude?: number;
            /** @example +2348012345678 */
            phone?: string;
            /** @example 100001 */
            postalCode?: string;
            /** @enum {string} */
            provider?: "GOOGLE_PLACES" | "MANUAL" | "OTHER";
            /** @example John Doe */
            recipientName?: string;
            /** @example Lagos */
            state?: string;
            /**
             * @description Code of the state. It identifies the state and decides the stored name; a state text that names another state is refused (ADDRESS_STATE_MISMATCH). Only used for Nigerian addresses: for any other country it is ignored and stored as null.
             * @example LA
             */
            stateCode?: string;
        };
        UpdateAdminNotificationRouteDto: {
            emailBodyTemplate?: Record<string, never>;
            emailRecipients?: string[];
            enabled?: boolean;
            notifyEmail?: boolean;
            notifySlack?: boolean;
            notifySms?: boolean;
            slackWebhookUrl?: Record<string, never>;
            smsBodyTemplate?: Record<string, never>;
            smsRecipients?: string[];
            subjectTemplate?: Record<string, never>;
        };
        UpdateAdminRoleDto: {
            description?: string;
            name?: string;
            permissions?: string[];
        };
        UpdateAdminUserRoleDto: {
            /** @description Required when granting ORGANIZER (creates an equivalent APPROVED application from CUSTOMER) and when setting CUSTOMER. The ADMIN role is refused with 400: admins are added by invitation. */
            reason?: string;
            /** @enum {string} */
            role: "ADMIN" | "CUSTOMER" | "ORGANIZER";
        };
        UpdateBulkPricingDto: {
            /** @example NGN */
            currency?: string;
            /**
             * @description Maximum quantity (inclusive); omit for open-ended
             * @example 24
             */
            maxQuantity?: number;
            /**
             * @description Minimum quantity for this tier
             * @example 10
             */
            minQuantity?: number;
            /**
             * @description Price per unit in this tier
             * @example 4500
             */
            pricePerUnit?: number;
            productId?: string;
            /** @description Variant-specific tier; omit for product-level */
            variantId?: string;
        };
        UpdateCampaignBasicsDto: {
            /** @example Raising funds for our school */
            description?: Record<string, never>;
            /** @example 2025-02-28T23:59:59Z */
            endDate?: Record<string, never> | null;
            /**
             * @description Expected draftRevision; stale values yield 409 CAMPAIGN_STALE_REVISION
             * @example 1
             */
            expectedRevision: number;
            /**
             * @description Goal in NGN major units; omit or null to clear
             * @example 500000
             */
            goalAmount?: Record<string, never> | null;
            /** @example school-fundraiser-2025 */
            slug?: string;
            /** @example 2025-02-01T00:00:00Z */
            startDate?: Record<string, never> | null;
            /** @example Our story... */
            story?: Record<string, never>;
            /** @example School Fundraiser 2025 */
            title?: string;
        };
        UpdateCampaignOfferDto: {
            /** @example design-2 */
            designId?: string;
            /**
             * @description Expected draftRevision; stale values yield 409 CAMPAIGN_STALE_REVISION
             * @example 1
             */
            expectedRevision: number;
            /**
             * @description Selling price in NGN major units (≥ current server floor)
             * @example 16000
             */
            price?: number;
        };
        UpdateCampaignPayoutPolicyDto: {
            /**
             * @description Override site payout mode for this campaign, or null to clear and use site default (admin only)
             * @enum {string|null}
             */
            payoutModeOverride?: "AUTO_APPROVAL_REQUIRED" | "AUTO_EXECUTE" | "MANUAL" | null;
        };
        UpdateCampaignStatusDto: {
            /** @enum {string} */
            status: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
        };
        UpdateCategoryDto: {
            /** @example Comfortable cotton t-shirts */
            description?: string;
            /** @example T-Shirts */
            name?: string;
            /** @example t-shirts */
            slug?: string;
        };
        UpdateDesignDto: {
            /** @description Structured design data (version, views, layers per view) */
            designData?: Record<string, never>;
            /** @example My Tee Design */
            name?: string;
        };
        UpdateDiscountDto: {
            /** @description Campaign IDs when scope is CAMPAIGN */
            campaignIds?: string[];
            /**
             * @description null removes the code
             * @example SAVE10
             */
            code?: string | null;
            /**
             * @description Required when type is FIXED
             * @example NGN
             */
            currency?: string;
            /** @description null removes the end date */
            endAt?: string | null;
            /** @description null removes the limit (unlimited) */
            maxRedemptions?: number | null;
            /** @description null removes the minimum order amount */
            minOrderAmount?: number | null;
            /** @description Product IDs when scope is PRODUCT */
            productIds?: string[];
            /** @enum {string} */
            scope?: "CAMPAIGN" | "ORDER" | "PRODUCT" | "VARIANT";
            /** @description null removes the start date */
            startAt?: string | null;
            /**
             * @default ACTIVE
             * @enum {string}
             */
            status: "ACTIVE" | "INACTIVE";
            /** @enum {string} */
            type?: "BULK" | "FIXED" | "PERCENTAGE";
            /**
             * @description For FIXED: amount; requires currency
             * @example 500
             */
            valueAmount?: number;
            /**
             * @description For PERCENTAGE: 0–100
             * @example 10
             */
            valuePercent?: number;
            /** @description Variant IDs when scope is VARIANT */
            variantIds?: string[];
        };
        UpdateInventoryDto: {
            /**
             * @description The stock on hand the page showed. Required with stockOnHand (0 when the variant had no stock row); a different current stock answers 409 and nothing is written.
             * @example 100
             */
            expectedStockOnHand?: number;
            /**
             * @description Variant isAvailable flag
             * @example true
             */
            isAvailable?: boolean;
            /** @example 10 */
            lowStockThreshold?: number;
            /** @example 100 */
            stockOnHand?: number;
            /** @example true */
            trackInventory?: boolean;
        };
        UpdateNotificationPreferencesDto: {
            preferences: {
                /** @enum {string} */
                category: "MARKETING" | "ORGANISER_OPERATIONAL" | "SECURITY" | "TRANSACTIONAL";
                /** @enum {string} */
                channel: "EMAIL" | "SMS";
                enabled: boolean;
            }[];
        };
        UpdateOptionDto: {
            /**
             * @description Unique per product. `colour` is saved as `color`.
             * @example size
             */
            code?: string;
            /** @example Size */
            name?: string;
            /** @example 0 */
            sortOrder?: number;
        };
        UpdateOptionValueDto: {
            /** @example Large */
            displayName?: string;
            /**
             * @description Free data of the value. On a color option it must be an object, and `hex`, when present, a hex color code (`#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa`).
             * @example {
             *       "hex": "#000000"
             *     }
             */
            metadata?: Record<string, never>;
            /** @example 0 */
            sortOrder?: number;
            /** @example L */
            valueCode?: string;
        };
        UpdateOrderStatusDto: {
            /** @enum {string} */
            status: "CANCELLED" | "PROCESSING";
        };
        UpdatePayoutProfileDto: {
            accountName?: string;
            accountNumber?: string;
            /** @description Changing bank identity clears recipient codes, bumps destinationVersion, and requires re-verification (TTW-042). Existing payout snapshots are unaffected. */
            bankCode?: string;
            bankName?: string;
            isDefault?: boolean;
            label?: string;
        };
        UpdatePrintAreaDto: {
            /** @example 0.5 */
            height?: number;
            /** @example 6 */
            maxColors?: number;
            /** @example 5 */
            maxLayers?: number;
            /** @example false */
            rotationAllowed?: boolean;
            /** @example 0.6 */
            width?: number;
            /** @example 0.1 */
            x?: number;
            /** @example 0.2 */
            y?: number;
        };
        UpdateProductDto: {
            /** @example prod-cat-1 */
            categoryId?: string;
            /** @example Soft cotton t-shirt */
            description?: string;
            /**
             * @description Shows the "2-Day Express Production Available" tag on the product card. Display only: it changes no price or delivery time.
             * @example true
             */
            expressProduction?: boolean;
            /**
             * @description Real-life height of the item in millimetres. Admin reference only; does not affect shipping or price.
             * @example 700
             */
            heightMm?: Record<string, never> | null;
            /**
             * @description Shows the "Best Seller" badge on the product card. Set by an admin, not computed from sales.
             * @example true
             */
            isBestSeller?: boolean;
            /** @example Classic Cotton Tee */
            name?: string;
            /** @example 40 */
            packageHeightMm?: number;
            /** @example 320 */
            packageLengthMm?: number;
            /** @example 240 */
            packageWidthMm?: number;
            /** @example classic-cotton-tee */
            slug?: string;
            /** @enum {string} */
            status?: "ACTIVE" | "ARCHIVED" | "DRAFT";
            /** @example 300 */
            weightGrams?: number;
            /**
             * @description Real-life width of the item in millimetres. Admin reference only; does not affect shipping or price.
             * @example 500
             */
            widthMm?: Record<string, never> | null;
        };
        UpdateProductImageDto: {
            /** @example Front view */
            altText?: string;
            /** @example media-asset-id */
            mediaAssetId?: string;
            /** @example 0 */
            sortOrder?: number;
            /** @example variant-id */
            variantId?: string;
        };
        UpdateProductImageRoleDto: {
            /** @example product-view-id */
            productViewId?: string;
            /** @enum {string} */
            role?: "GALLERY" | "THUMBNAIL" | "WORKSHOP_TEMPLATE";
            /** @example 0 */
            sortOrder?: number;
        };
        UpdateProductPriceDto: {
            /** @example 15000 */
            amount?: number;
            /** @example 20000 */
            compareAt?: number;
            /** @enum {string} */
            currency?: "NGN";
        };
        UpdateProductViewDto: {
            /** @example Front */
            displayName?: string;
            /** @example false */
            isDefault?: boolean;
            /** @example true */
            isDesignable?: boolean;
            /** @example front */
            key?: string;
            /** @example 0 */
            sortOrder?: number;
        };
        UpdateProfileDto: {
            /** @example John */
            firstName?: string;
            /** @example Doe */
            lastName?: string;
            /** @example +2348012345678 */
            phone?: string;
        };
        UpdateShipmentStatusDto: {
            /** @description Required with supersedesEventId — audit reason */
            correctionReason?: string;
            /** @description Customer-safe exception override (max 500) */
            customerMessage?: string;
            /** @enum {string} */
            exceptionCode?: "ADDRESS_FAILURE" | "CUSTOMER_UNAVAILABLE" | "DAMAGED" | "LATE" | "LOST" | "OTHER";
            /** @description Idempotency key unique per shipment for this transition */
            idempotencyKey: string;
            occurredAt?: string;
            privateNotes?: string;
            /** @enum {string} */
            status: "CANCELLED" | "DELIVERED" | "DISPATCHED" | "EXCEPTION" | "IN_TRANSIT" | "OUT_FOR_DELIVERY";
            /** @description Required when correcting a prior mistaken event */
            supersedesEventId?: string;
            /** @description Required when status is DISPATCHED (and later non-cancel) */
            trackingNumber?: string;
            /** @description https URL on the interim allowlist */
            trackingUrl?: string;
        };
        UpdateShippingRateDto: {
            /**
             * @description What the brackets measure. Send null to clear every bracket (flat fee only).
             * @enum {string|null}
             */
            bracketBasis?: "QUANTITY" | "WEIGHT_GRAMS" | null;
            /** @description The full new list of brackets (replaces the old one). Leave out to keep the current brackets. */
            brackets?: {
                /**
                 * @description Fee charged from `minValue`
                 * @example 4000
                 */
                fee: number;
                /**
                 * @description Smallest total (grams or items) this bracket applies to, inclusive. Whole number, at least 1.
                 * @example 10
                 */
                minValue: number;
            }[];
            /**
             * @default NGN
             * @enum {string}
             */
            currency: "NGN";
            /** @description ISO date string */
            effectiveFrom?: Record<string, never>;
            /** @description ISO date string */
            effectiveTo?: Record<string, never>;
            /**
             * @description Flat fee amount
             * @example 1500
             */
            flatFee?: number;
            isActive?: boolean;
            /** @example 5 */
            maxDeliveryDays?: Record<string, never>;
            /** @example 2 */
            minDeliveryDays?: Record<string, never>;
            /**
             * @default 100
             * @example 100
             */
            priority: number;
            /** @enum {string} */
            provider?: "INTERNAL";
            /**
             * @description Name of the delivery option customers choose (TTW-153). Saved in capitals.
             * @example EXPRESS
             */
            serviceLevel?: string;
        };
        UpdateShippingRuleDto: {
            /**
             * @description ISO 3166-1 alpha-2 country code. Full-width and lower-case letters are folded to upper-case ASCII; a value that is not a real code is refused with 400.
             * @example NG
             */
            countryCode?: string;
            isActive?: boolean;
            /** @example LA */
            matchContext?: Record<string, never>;
            /** @enum {string} */
            matchType?: "ADMIN1" | "ADMIN2" | "CITY" | "POSTAL_CODE" | "POSTAL_PREFIX";
            /** @example LA */
            matchValue?: string;
        };
        UpdateShippingZoneDto: {
            isActive?: boolean;
            name?: string;
        };
        UpdateSiteSettingsDto: {
            /**
             * @description Auto-retry failed Paystack transfers
             * @default true
             */
            autoRetryFailedPayouts: boolean;
            /** @enum {string} */
            currency?: "NGN";
            /**
             * @description Seller address printed on VAT invoices (TTW-108). An empty string clears it.
             * @example 1 Example Road, Ikeja, Lagos, Nigeria
             */
            invoiceSellerAddress?: string;
            /**
             * @description Seller legal name printed on VAT invoices (TTW-108). An empty string clears it. Invoices cannot be issued while it is empty.
             * @example Tamiym Workshop Ltd
             */
            invoiceSellerLegalName?: string;
            /**
             * @description Seller tax identification number printed on VAT invoices (TTW-108). An empty string clears it.
             * @example 12345678-0001
             */
            invoiceSellerTaxNumber?: string;
            /**
             * @description Minimum payout amount in NGN
             * @example 1000
             */
            minimumPayoutAmount?: number;
            /**
             * @description Payout cadence in days (e.g. 7 = weekly)
             * @example 7
             */
            payoutCadenceDays?: number;
            /**
             * @description Fundraiser payout mode: MANUAL, AUTO_APPROVAL_REQUIRED, AUTO_EXECUTE. AUTO_EXECUTE requires PAYOUT_AUTO_EXECUTE_ENABLED=true (TTW-042).
             * @enum {string}
             */
            payoutMode?: "AUTO_APPROVAL_REQUIRED" | "AUTO_EXECUTE" | "MANUAL";
            /**
             * @description Settlement hold days before payout eligibility
             * @example 7
             */
            payoutSettlementHoldDays?: number;
            /** @default true */
            pricesIncludeVat: boolean;
            /** @default true */
            vatAppliesToShipping: boolean;
            /**
             * @description VAT rate (e.g. 0.075 for 7.5%). At most 4 decimal places, the stored precision; finer values are rejected rather than rounded (TTW-084).
             * @example 0.075
             */
            vatRate?: number;
        };
        UpdateTemplateEffectDto: {
            /** @enum {string} */
            effectType?: "HIDE" | "REPLACE_IMAGE" | "SHOW" | "TINT";
            /**
             * @example {
             *       "opacity": 0.8
             *     }
             */
            meta?: Record<string, never>;
            /** @example option-id */
            optionId?: string;
            /** @example option-value-id */
            optionValueId?: string;
            /** @example replacement-image-id */
            replacementImageId?: string;
            /** @example template-layer-id */
            templateLayerId?: string;
            /** @example #00FF00 */
            tintHex?: string;
        };
        UpdateTemplateLayerDto: {
            /** @enum {string} */
            blendMode?: "DARKEN" | "LIGHTEN" | "MULTIPLY" | "NORMAL" | "OVERLAY" | "SCREEN";
            /** @example Base layer */
            displayName?: string;
            /** @example image-id */
            imageId?: string;
            /** @example base */
            key?: string;
            /** @enum {string} */
            layerType?: "BASE" | "DETAIL" | "HIGHLIGHT" | "MASK_OVERLAY" | "OUTLINE" | "SHADOW";
            /**
             * @example {
             *       "scale": 1
             *     }
             */
            meta?: Record<string, never>;
            /** @example 1 */
            opacity?: number;
            /** @example 0 */
            zIndex?: number;
        };
        UpdateVariantDto: {
            /** @example true */
            isAvailable?: boolean;
            /** @example Small / Red */
            name?: string;
            /** @example 40 */
            packageHeightMm?: number;
            /** @example 320 */
            packageLengthMm?: number;
            /** @example 240 */
            packageWidthMm?: number;
            /** @example SKU-TEE-S-RED */
            sku?: string;
            /** @example 320 */
            weightGrams?: number;
        };
        UpdateVariantPriceDto: {
            /** @example 16000 */
            amount?: number;
            /** @example 20000 */
            compareAt?: number;
            /** @enum {string} */
            currency?: "NGN";
        };
        /** @enum {string} */
        UserRole: "ADMIN" | "CUSTOMER" | "ORGANIZER";
        /** @enum {string} */
        UserStatus: "ACTIVE" | "DELETED" | "SUSPENDED";
        VerifyEmailDto: {
            /**
             * @description Email verification token
             * @example clx...
             */
            token: string;
        };
        VerifySignupCodeDto: {
            /**
             * @description Six-digit code from the email
             * @example 123456
             */
            code: string;
            /**
             * @description Token returned by `register/start`; binds this browser to the sign-up
             * @example aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
             */
            signupToken: string;
        };
        ViewSurchargeResponseDto: {
            /**
             * @description Decimal string with 2 places
             * @example 1000.00
             */
            amount: string;
            /**
             * @example NGN
             * @enum {string}
             */
            currency: "NGN";
            /** @description Product view (front, back, ...) it applies to */
            viewId: string;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    AdminInvitationsController_list: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Pending invitations */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Role the invitee receives on acceptance */
                        adminRole: {
                            id?: string;
                            name?: string;
                        } | null;
                        /**
                         * Format: date-time
                         * @description When the latest invitation to this address was sent.
                         */
                        createdAt: string;
                        /** @example new.admin@example.com */
                        email: string;
                        /** Format: date-time */
                        expiresAt: string;
                        firstName: string;
                        id: string;
                        invitedBy: {
                            firstName?: string;
                            id?: string;
                            lastName?: string;
                        } | null;
                        lastName: string;
                        reason: string;
                    }[];
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminInvitationsController_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Id of the admin role the invitee receives. You can only choose a role whose permissions you all hold. */
                    adminRoleId: string;
                    /**
                     * @description Address of the person to invite. Must not belong to any existing account, whatever its status.
                     * @example new.admin@example.com
                     */
                    email: string;
                    /** @example Nia */
                    firstName: string;
                    /** @example Okoro */
                    lastName: string;
                    /**
                     * @description Why this person needs admin access. Kept in the audit log.
                     * @example Joins the support rota
                     */
                    reason: string;
                };
            };
        };
        responses: {
            /** @description Invitation created and the email queued */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Role the invitee receives on acceptance */
                        adminRole: {
                            id?: string;
                            name?: string;
                        } | null;
                        /**
                         * Format: date-time
                         * @description When the latest invitation to this address was sent.
                         */
                        createdAt: string;
                        /** @example new.admin@example.com */
                        email: string;
                        /** Format: date-time */
                        expiresAt: string;
                        firstName: string;
                        id: string;
                        invitedBy: {
                            firstName?: string;
                            id?: string;
                            lastName?: string;
                        } | null;
                        lastName: string;
                        reason: string;
                    };
                };
            };
            /** @description Invalid body */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The address already belongs to an account (any status). Invite a different address. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Hourly limit, resend cooldown or pending-invitation cap reached */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminInvitationsController_listPage: {
        parameters: {
            query?: {
                page?: number;
                limit?: number;
                /** @description Email or name substring */
                q?: string;
                /** @description PENDING: the link still works. EXPIRED: the 3-day link has run out. Omit for both. */
                status?: "EXPIRED" | "PENDING";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page: `{ items, total, page, limit, totalPages }`. Items are the invitation view plus `status` (PENDING or EXPIRED). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            /** @description Role the invitee receives on acceptance */
                            adminRole: {
                                id?: string;
                                name?: string;
                            } | null;
                            /**
                             * Format: date-time
                             * @description When the latest invitation to this address was sent.
                             */
                            createdAt: string;
                            /** @example new.admin@example.com */
                            email: string;
                            /** Format: date-time */
                            expiresAt: string;
                            firstName: string;
                            id: string;
                            invitedBy: {
                                firstName?: string;
                                id?: string;
                                lastName?: string;
                            } | null;
                            lastName: string;
                            reason: string;
                            /** @enum {string} */
                            status: "EXPIRED" | "PENDING";
                        }[];
                        limit: number;
                        page: number;
                        total: number;
                        totalPages: number;
                    };
                };
            };
            /** @description Invalid status, page or limit */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminInvitationsController_revoke: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Invitation id */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Revoked */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not found: already accepted, revoked, replaced or expired */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminRolesController_assign: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Admin user id */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Id of the admin role to give */
                    roleId: string;
                };
            };
        };
        responses: {
            /** @description `{ id, adminRole: { id, name } }` */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unknown role */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing permission, or escalation */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Admin not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Last role manager */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AnalyticsController_getCampaignSnapshot: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                campaignId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Campaign snapshot */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold analytics.view */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AnalyticsController_drilldownOrders: {
        parameters: {
            query?: {
                /** @description Inclusive Lagos calendar start date (YYYY-MM-DD) */
                dateFrom?: string;
                /** @description Inclusive Lagos calendar end date (YYYY-MM-DD) */
                dateTo?: string;
                /** @description Filter to a single campaign id */
                campaignId?: string;
                /** @description Orders that include at least one line for this product */
                productId?: string;
                orderStatus?: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                paymentStatus?: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
                /** @description STORE = no campaign; FUNDRAISER = campaign order */
                channel?: "FUNDRAISER" | "STORE";
                /** @description v1 supports NGN only */
                currency?: "NGN";
                /** @description Export entity (orders|campaigns). Unknown values rejected. */
                entity?: "campaigns" | "orders";
                /** @description Opaque cursor (entity id) for drill-down pagination */
                cursor?: string;
                /** @description Drill-down page size (1–100) */
                take?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Paginated order rows + meta */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold analytics.view */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AnalyticsController_drilldownPayouts: {
        parameters: {
            query?: {
                /** @description Inclusive Lagos calendar start date (YYYY-MM-DD) */
                dateFrom?: string;
                /** @description Inclusive Lagos calendar end date (YYYY-MM-DD) */
                dateTo?: string;
                /** @description Filter to a single campaign id */
                campaignId?: string;
                /** @description Orders that include at least one line for this product */
                productId?: string;
                orderStatus?: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                paymentStatus?: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
                /** @description STORE = no campaign; FUNDRAISER = campaign order */
                channel?: "FUNDRAISER" | "STORE";
                /** @description v1 supports NGN only */
                currency?: "NGN";
                /** @description Export entity (orders|campaigns). Unknown values rejected. */
                entity?: "campaigns" | "orders";
                /** @description Opaque cursor (entity id) for drill-down pagination */
                cursor?: string;
                /** @description Drill-down page size (1–100) */
                take?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold analytics.view */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AnalyticsController_drilldownReconciliation: {
        parameters: {
            query?: {
                /** @description Inclusive Lagos calendar start date (YYYY-MM-DD) */
                dateFrom?: string;
                /** @description Inclusive Lagos calendar end date (YYYY-MM-DD) */
                dateTo?: string;
                /** @description Filter to a single campaign id */
                campaignId?: string;
                /** @description Orders that include at least one line for this product */
                productId?: string;
                orderStatus?: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                paymentStatus?: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
                /** @description STORE = no campaign; FUNDRAISER = campaign order */
                channel?: "FUNDRAISER" | "STORE";
                /** @description v1 supports NGN only */
                currency?: "NGN";
                /** @description Export entity (orders|campaigns). Unknown values rejected. */
                entity?: "campaigns" | "orders";
                /** @description Opaque cursor (entity id) for drill-down pagination */
                cursor?: string;
                /** @description Drill-down page size (1–100) */
                take?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold analytics.view */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AnalyticsController_drilldownRefunds: {
        parameters: {
            query?: {
                /** @description Inclusive Lagos calendar start date (YYYY-MM-DD) */
                dateFrom?: string;
                /** @description Inclusive Lagos calendar end date (YYYY-MM-DD) */
                dateTo?: string;
                /** @description Filter to a single campaign id */
                campaignId?: string;
                /** @description Orders that include at least one line for this product */
                productId?: string;
                orderStatus?: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                paymentStatus?: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
                /** @description STORE = no campaign; FUNDRAISER = campaign order */
                channel?: "FUNDRAISER" | "STORE";
                /** @description v1 supports NGN only */
                currency?: "NGN";
                /** @description Export entity (orders|campaigns). Unknown values rejected. */
                entity?: "campaigns" | "orders";
                /** @description Opaque cursor (entity id) for drill-down pagination */
                cursor?: string;
                /** @description Drill-down page size (1–100) */
                take?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold analytics.view */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AnalyticsController_drilldownSettlements: {
        parameters: {
            query?: {
                /** @description Inclusive Lagos calendar start date (YYYY-MM-DD) */
                dateFrom?: string;
                /** @description Inclusive Lagos calendar end date (YYYY-MM-DD) */
                dateTo?: string;
                /** @description Filter to a single campaign id */
                campaignId?: string;
                /** @description Orders that include at least one line for this product */
                productId?: string;
                orderStatus?: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                paymentStatus?: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
                /** @description STORE = no campaign; FUNDRAISER = campaign order */
                channel?: "FUNDRAISER" | "STORE";
                /** @description v1 supports NGN only */
                currency?: "NGN";
                /** @description Export entity (orders|campaigns). Unknown values rejected. */
                entity?: "campaigns" | "orders";
                /** @description Opaque cursor (entity id) for drill-down pagination */
                cursor?: string;
                /** @description Drill-down page size (1–100) */
                take?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold analytics.view */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AnalyticsController_exportCsv: {
        parameters: {
            query?: {
                /** @description Inclusive Lagos calendar start date (YYYY-MM-DD) */
                dateFrom?: string;
                /** @description Inclusive Lagos calendar end date (YYYY-MM-DD) */
                dateTo?: string;
                /** @description Filter to a single campaign id */
                campaignId?: string;
                /** @description Orders that include at least one line for this product */
                productId?: string;
                orderStatus?: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                paymentStatus?: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
                /** @description STORE = no campaign; FUNDRAISER = campaign order */
                channel?: "FUNDRAISER" | "STORE";
                /** @description v1 supports NGN only */
                currency?: "NGN";
                /** @description Export entity (orders|campaigns). Unknown values rejected. */
                entity?: "campaigns" | "orders";
                /** @description Opaque cursor (entity id) for drill-down pagination */
                cursor?: string;
                /** @description Drill-down page size (1–100) */
                take?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description CSV file */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unknown entity / limit / filters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AnalyticsController_getMoneyMetrics: {
        parameters: {
            query?: {
                /** @description Inclusive Lagos calendar start date (YYYY-MM-DD) */
                dateFrom?: string;
                /** @description Inclusive Lagos calendar end date (YYYY-MM-DD) */
                dateTo?: string;
                /** @description Filter to a single campaign id */
                campaignId?: string;
                /** @description Orders that include at least one line for this product */
                productId?: string;
                orderStatus?: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                paymentStatus?: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
                /** @description STORE = no campaign; FUNDRAISER = campaign order */
                channel?: "FUNDRAISER" | "STORE";
                /** @description v1 supports NGN only */
                currency?: "NGN";
                /** @description Export entity (orders|campaigns). Unknown values rejected. */
                entity?: "campaigns" | "orders";
                /** @description Opaque cursor (entity id) for drill-down pagination */
                cursor?: string;
                /** @description Drill-down page size (1–100) */
                take?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Money metrics with meta */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold analytics.view */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AnalyticsController_getOverview: {
        parameters: {
            query?: {
                /** @description Inclusive Lagos calendar start date (YYYY-MM-DD) */
                dateFrom?: string;
                /** @description Inclusive Lagos calendar end date (YYYY-MM-DD) */
                dateTo?: string;
                /** @description Filter to a single campaign id */
                campaignId?: string;
                /** @description Orders that include at least one line for this product */
                productId?: string;
                orderStatus?: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                paymentStatus?: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
                /** @description STORE = no campaign; FUNDRAISER = campaign order */
                channel?: "FUNDRAISER" | "STORE";
                /** @description v1 supports NGN only */
                currency?: "NGN";
                /** @description Export entity (orders|campaigns). Unknown values rejected. */
                entity?: "campaigns" | "orders";
                /** @description Opaque cursor (entity id) for drill-down pagination */
                cursor?: string;
                /** @description Drill-down page size (1–100) */
                take?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Overview metrics with meta */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid filters / reversed window */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AnalyticsController_getPayoutOverview: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Payout run and payout counts */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold analytics.view */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminAuditLogsController_list: {
        parameters: {
            query?: {
                /** @description Type of the changed object, e.g. ProductPrice */
                entityType?: string;
                /** @description Id of the changed object */
                entityId?: string;
                /** @description Type of the parent object, e.g. Product */
                targetType?: string;
                /** @description Id of the parent object */
                targetId?: string;
                /** @description Who made the change */
                actorUserId?: string;
                family?: "admin" | "campaign" | "catalog" | "discount" | "inventory" | "notification" | "organizer" | "refund" | "shipping";
                /** @description One exact event name. Must belong to a readable family, otherwise 400. */
                eventName?: string;
                /** @description From this instant (ISO 8601), inclusive */
                from?: string;
                /** @description Until this instant (ISO 8601), exclusive */
                to?: string;
                /** @description `nextCursor` of the previous page */
                cursor?: string;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            /** @example UPDATE */
                            action: string;
                            /** @description null when the account no longer exists or the change was made by the system */
                            actor: {
                                /** @description First and last name, or the e-mail when there is no name */
                                displayName: string;
                                id: string;
                                /** @enum {string} */
                                role: "ADMIN" | "CUSTOMER" | "ORGANIZER";
                            } | null;
                            /** @description Values after the change (secrets masked) */
                            after?: Record<string, never> | null;
                            /** @description Values before the change (secrets masked) */
                            before?: Record<string, never> | null;
                            /** @description Top-level fields that differ between before and after */
                            changedFields: string[];
                            entityId: string;
                            entityType: string;
                            /** @example catalog.variant_price.update */
                            eventName: string;
                            /** @example catalog */
                            family: string;
                            id: string;
                            metadata?: Record<string, never> | null;
                            note?: Record<string, never> | null;
                            /** Format: date-time */
                            occurredAt: string;
                            /** @example SUCCESS */
                            outcome: string;
                            requestId?: Record<string, never> | null;
                            /** @example ADMIN_API */
                            source: string;
                            targetId?: Record<string, never> | null;
                            targetType?: Record<string, never> | null;
                            /** @description True when before, after or metadata was too large and was cut */
                            truncated: boolean;
                        }[];
                        nextCursor: string | null;
                    };
                };
            };
            /** @description Bad filter, date range, cursor, or an event that is not readable */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the audit.view permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminBulkPricingController_findAll: {
        parameters: {
            query?: {
                page?: number;
                limit?: number;
                /** @description Only tiers of this product */
                productId?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of tiers */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            currency: string;
                            id: string;
                            maxQuantity?: number | null;
                            minQuantity: number;
                            /** @description Decimal amount */
                            pricePerUnit: string;
                            /** @description Product: id, name, slug */
                            product: {
                                [key: string]: unknown;
                            };
                            productId: string;
                            /** @description Variant: id, name, sku */
                            variant?: {
                                [key: string]: unknown;
                            } | null;
                            variantId?: string | null;
                        }[];
                        limit: number;
                        page: number;
                        total: number;
                        totalPages: number;
                    };
                };
            };
            /** @description Invalid page, limit or filter */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminBulkPricingController_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example NGN */
                    currency: string;
                    /**
                     * @description Maximum quantity (inclusive); omit for open-ended
                     * @example 24
                     */
                    maxQuantity?: number;
                    /**
                     * @description Minimum quantity for this tier
                     * @example 10
                     */
                    minQuantity: number;
                    /**
                     * @description Price per unit in this tier
                     * @example 4500
                     */
                    pricePerUnit: number;
                    productId: string;
                    /** @description Variant-specific tier; omit for product-level */
                    variantId?: string;
                };
            };
        };
        responses: {
            /** @description Tier created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Overlap, invalid range, a quantity above the limit, or a variant that does not belong to the product */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the pricing.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminBulkPricingController_remove: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Bulk pricing tier ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Tier deleted */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the pricing.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Tier not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminBulkPricingController_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Bulk pricing tier ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example NGN */
                    currency?: string;
                    /**
                     * @description Maximum quantity (inclusive); omit for open-ended
                     * @example 24
                     */
                    maxQuantity?: number;
                    /**
                     * @description Minimum quantity for this tier
                     * @example 10
                     */
                    minQuantity?: number;
                    /**
                     * @description Price per unit in this tier
                     * @example 4500
                     */
                    pricePerUnit?: number;
                    productId?: string;
                    /** @description Variant-specific tier; omit for product-level */
                    variantId?: string;
                };
            };
        };
        responses: {
            /** @description Tier updated */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Overlap, invalid range, or a quantity above the limit */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the pricing.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Tier not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminCampaignsController_findAll: {
        parameters: {
            query?: {
                page?: number;
                limit?: number;
                status?: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
                /** @description Moderation queue: review (status REVIEW), blocked (a design not approved, or the campaign flagged or rejected), live (ACTIVE) */
                queue?: "blocked" | "live" | "review";
                /** @description Only campaigns that need an admin: REVIEW, PAUSED or DISABLED */
                attention?: boolean;
                /** @description Title, slug, organiser email or name substring */
                q?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of campaigns, newest first */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            /** Format: date-time */
                            createdAt: string;
                            currency: string;
                            /** @description Decimal amount */
                            currentAmount?: Record<string, never> | null;
                            /** @description Decimal amount */
                            goalAmount?: Record<string, never> | null;
                            id: string;
                            moderationNotes?: string | null;
                            moderationStatus: "APPROVED" | "FLAGGED" | "PENDING" | "REJECTED";
                            /** @description Organiser: id, email, firstName, lastName */
                            organizer: {
                                [key: string]: unknown;
                            };
                            payoutModeOverride?: string | null;
                            /** @description Products with their design moderation status */
                            products: {
                                [key: string]: unknown;
                            }[];
                            rejectionReason?: string | null;
                            slug: string;
                            status: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
                            title: string;
                            /** Format: date-time */
                            updatedAt: string;
                        }[];
                        limit: number;
                        page: number;
                        total: number;
                        totalPages: number;
                    };
                };
            };
            /** @description Invalid page, limit or filter */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminCampaignsController_options: {
        parameters: {
            query?: {
                status?: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Campaign options */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminCampaignsController_queueCounts: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Queue sizes */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminPayoutsController_initiatePayout: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                campaignId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example 5000 */
                    amount: number;
                    reason?: string;
                };
            };
        };
        responses: {
            /** @description Payout initiated */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid amount or no payout profile */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the payouts.approve permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminPayoutsController_requestManualAdjustment: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                campaignId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Payout amount (NGN)
                     * @example 5000
                     */
                    amount: number;
                    /**
                     * @description Required reason for off-ledger payout
                     * @example Goodwill adjustment per organizer request
                     */
                    reason: string;
                };
            };
        };
        responses: {
            /** @description Manual adjustment requested */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid amount or no payout profile */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the payouts.prepare permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminCampaignsController_findOne: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Campaign ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Campaign detail with organizer, offers (product image, design, selling prices) and readiness */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        approvedRevision: number | null;
                        /** Format: date-time */
                        createdAt: string;
                        /** @example NGN */
                        currency: string;
                        currentAmount?: number | null;
                        description?: string | null;
                        draftRevision: number;
                        /** Format: date-time */
                        endDate?: string | null;
                        goalAmount?: number | null;
                        id: string;
                        moderationNotes?: string | null;
                        moderationStatus?: string | null;
                        organizer: {
                            /** @example organiser@example.com */
                            email: string;
                            firstName: string | null;
                            id: string;
                            lastName: string | null;
                        };
                        payoutModeOverride?: string | null;
                        products: {
                            design: {
                                id: string;
                                moderationNotes: string | null;
                                /** @example APPROVED */
                                moderationStatus: string;
                                name: string;
                                thumbnailUrl: string | null;
                            } | null;
                            id: string;
                            prices: {
                                /**
                                 * @description Decimal amount as a string, without trailing zeros
                                 * @example 7500
                                 */
                                amount: string;
                                /** @example NGN */
                                currency: string;
                            }[];
                            product: {
                                id: string;
                                /** @example Classic Tee */
                                name: string;
                                /** @example classic-tee */
                                slug: string;
                                /** @example ACTIVE */
                                status: string;
                                /** @description Thumbnail of the product (THUMB derivative of its THUMBNAIL image), or null when it has none. */
                                thumbnailUrl: string | null;
                            };
                        }[];
                        readiness: {
                            approvedRevision: number | null;
                            blockers: {
                                /** @example NO_OFFERS */
                                code: string;
                                /** @example Add at least one product offer. */
                                message: string;
                            }[];
                            draftRevision: number;
                            /**
                             * @description Which checks ran: to submit, to activate or to resume the campaign.
                             * @example activate
                             * @enum {string}
                             */
                            phase: "activate" | "resume" | "submit";
                            ready: boolean;
                            warnings: {
                                /** @example NO_OFFERS */
                                code: string;
                                /** @example Add at least one product offer. */
                                message: string;
                            }[];
                        };
                        readinessPolicyVersion: string;
                        rejectionReason?: string | null;
                        slug: string;
                        /** Format: date-time */
                        startDate?: string | null;
                        /** @example REVIEW */
                        status: string;
                        story?: string | null;
                        title: string;
                        /** Format: date-time */
                        updatedAt: string;
                    };
                };
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminCampaignsController_activate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Campaign ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Campaign activated */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not in REVIEW status, or readiness blockers (stable CAMPAIGN_READINESS_* codes) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminCampaignsController_extend: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Campaign ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description New end date (ISO 8601). It must be in the future and later than the current end date.
                     * @example 2027-03-31T23:59:59.000Z
                     */
                    endDate: string;
                };
            };
        };
        responses: {
            /** @description Campaign extended */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not ACTIVE or ENDED, invalid or not-later end date, revision mismatch, or readiness blockers (stable CAMPAIGN_READINESS_* codes) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminCampaignsController_updatePayoutPolicy: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Campaign ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Override site payout mode for this campaign, or null to clear and use site default (admin only)
                     * @enum {string|null}
                     */
                    payoutModeOverride?: "AUTO_APPROVAL_REQUIRED" | "AUTO_EXECUTE" | "MANUAL" | null;
                };
            };
        };
        responses: {
            /** @description Campaign payout policy updated */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid payoutModeOverride value (must be MANUAL, AUTO_APPROVAL_REQUIRED, AUTO_EXECUTE, or null) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the payouts.approve permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminCampaignsController_reject: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Campaign ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Internal admin notes (not shown to organiser)
                     * @example Flagged for misleading charity claims
                     */
                    notes?: string;
                    /**
                     * @description Reason shown to the organiser explaining why their campaign was rejected
                     * @example Campaign description contains prohibited content. Please revise and resubmit.
                     */
                    rejectionReason: string;
                };
            };
        };
        responses: {
            /** @description Campaign rejected and returned to DRAFT */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not in REVIEW status */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminCampaignsController_resume: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Campaign ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Campaign resumed */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not PAUSED, revision mismatch, or readiness blockers (stable CAMPAIGN_READINESS_* codes) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminCampaignsController_updateStatus: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Campaign ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    status: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
                };
            };
        };
        responses: {
            /** @description Campaign status updated */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid status transition */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminCategoriesController_findAll: {
        parameters: {
            query?: {
                page?: number;
                limit?: number;
                /** @description Name substring */
                q?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of categories */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            /** Format: date-time */
                            createdAt: string;
                            description?: string | null;
                            id: string;
                            name: string;
                            slug: string;
                            /** Format: date-time */
                            updatedAt: string;
                        }[];
                        limit: number;
                        page: number;
                        total: number;
                        totalPages: number;
                    };
                };
            };
            /** @description Invalid page, limit or filter */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminCategoriesController_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example Comfortable cotton t-shirts */
                    description?: string;
                    /** @example T-Shirts */
                    name: string;
                    /** @example t-shirts */
                    slug?: string;
                };
            };
        };
        responses: {
            /** @description Category created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminCategoriesController_options: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Category options */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminCategoriesController_remove: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Category ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Category deleted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Category not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminCategoriesController_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Category ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example Comfortable cotton t-shirts */
                    description?: string;
                    /** @example T-Shirts */
                    name?: string;
                    /** @example t-shirts */
                    slug?: string;
                };
            };
        };
        responses: {
            /** @description Category updated */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Category not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminDesignsController_findAll: {
        parameters: {
            query?: {
                page?: number;
                limit?: number;
                status?: "APPROVED" | "FLAGGED" | "PENDING" | "REJECTED";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of designs */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            /** Format: date-time */
                            createdAt: string;
                            id: string;
                            moderationNotes?: string | null;
                            moderationStatus: "APPROVED" | "FLAGGED" | "PENDING" | "REJECTED";
                            name: string;
                            /** @description Product: id, name, slug */
                            product: {
                                [key: string]: unknown;
                            };
                            thumbnailUrl?: string | null;
                            /** @description Owner: id, email, firstName, lastName */
                            user: {
                                [key: string]: unknown;
                            };
                        }[];
                        limit: number;
                        page: number;
                        total: number;
                        totalPages: number;
                    };
                };
            };
            /** @description Invalid page, limit or filter */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminDesignsController_findOne: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Design ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Design detail */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold moderation.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Design not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminDesignsController_updateModeration: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Design ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Optional admin notes stored alongside the moderation decision (internal only). Omit to keep the notes already stored; send null to clear them.
                     * @example Contains prohibited text in front-view layer
                     */
                    notes?: string | null;
                    /**
                     * @description Reason shown to the owner of the design in the rejection e-mail. Required when status is REJECTED, refused otherwise. Never put internal remarks here: they go in `notes`. Refused (400) when it contains scores or category labels. Line breaks become spaces.
                     * @example The logo on the front belongs to another brand.
                     */
                    reasonForOwner?: string;
                    /**
                     * @description Moderation outcome (APPROVED, REJECTED, or FLAGGED)
                     * @enum {string}
                     */
                    status: "APPROVED" | "FLAGGED" | "REJECTED";
                };
            };
        };
        responses: {
            /** @description Design moderation updated */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description reasonForOwner missing on a rejection, sent with another status, or not safe to show the owner */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Design not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminDiscountsController_findAll: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description List of discounts */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminDiscountsController_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Campaign IDs when scope is CAMPAIGN */
                    campaignIds?: string[];
                    /** @example SAVE10 */
                    code?: string;
                    /**
                     * @description Required when type is FIXED
                     * @example NGN
                     */
                    currency?: string;
                    endAt?: string;
                    maxRedemptions?: number;
                    minOrderAmount?: number;
                    /** @description Product IDs when scope is PRODUCT */
                    productIds?: string[];
                    /** @enum {string} */
                    scope: "CAMPAIGN" | "ORDER" | "PRODUCT" | "VARIANT";
                    startAt?: string;
                    /**
                     * @default ACTIVE
                     * @enum {string}
                     */
                    status?: "ACTIVE" | "INACTIVE";
                    /** @enum {string} */
                    type: "BULK" | "FIXED" | "PERCENTAGE";
                    /**
                     * @description For FIXED: amount; requires currency
                     * @example 500
                     */
                    valueAmount?: number;
                    /**
                     * @description For PERCENTAGE: 0–100
                     * @example 10
                     */
                    valuePercent?: number;
                    /** @description Variant IDs when scope is VARIANT */
                    variantIds?: string[];
                };
            };
        };
        responses: {
            /** @description Discount created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation failed (e.g. currency required for FIXED, or conflict) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the pricing.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminDiscountsController_findPage: {
        parameters: {
            query?: {
                page?: number;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of discounts, newest first: `{ items, total, page, limit, totalPages }`. Items have the same shape as `GET /admin/discounts`. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid page or limit */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminDiscountsController_findOne: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Discount ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Discount */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Discount not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminDiscountsController_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Discount ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Campaign IDs when scope is CAMPAIGN */
                    campaignIds?: string[];
                    /**
                     * @description null removes the code
                     * @example SAVE10
                     */
                    code?: string | null;
                    /**
                     * @description Required when type is FIXED
                     * @example NGN
                     */
                    currency?: string;
                    /** @description null removes the end date */
                    endAt?: string | null;
                    /** @description null removes the limit (unlimited) */
                    maxRedemptions?: number | null;
                    /** @description null removes the minimum order amount */
                    minOrderAmount?: number | null;
                    /** @description Product IDs when scope is PRODUCT */
                    productIds?: string[];
                    /** @enum {string} */
                    scope?: "CAMPAIGN" | "ORDER" | "PRODUCT" | "VARIANT";
                    /** @description null removes the start date */
                    startAt?: string | null;
                    /**
                     * @default ACTIVE
                     * @enum {string}
                     */
                    status?: "ACTIVE" | "INACTIVE";
                    /** @enum {string} */
                    type?: "BULK" | "FIXED" | "PERCENTAGE";
                    /**
                     * @description For FIXED: amount; requires currency
                     * @example 500
                     */
                    valueAmount?: number;
                    /**
                     * @description For PERCENTAGE: 0–100
                     * @example 10
                     */
                    valuePercent?: number;
                    /** @description Variant IDs when scope is VARIANT */
                    variantIds?: string[];
                };
            };
        };
        responses: {
            /** @description Discount updated */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation failed */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the pricing.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Discount not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShippingController_listStates: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description List of states */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShippingController_listLgas: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description State code (e.g. LA) */
                code: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description List of LGAs */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description State not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminInventoryController_updateVariant: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Variant ID */
                variantId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description The stock on hand the page showed. Required with stockOnHand (0 when the variant had no stock row); a different current stock answers 409 and nothing is written.
                     * @example 100
                     */
                    expectedStockOnHand?: number;
                    /**
                     * @description Variant isAvailable flag
                     * @example true
                     */
                    isAvailable?: boolean;
                    /** @example 10 */
                    lowStockThreshold?: number;
                    /** @example 100 */
                    stockOnHand?: number;
                    /** @example true */
                    trackInventory?: boolean;
                };
            };
        };
        responses: {
            /** @description Inventory updated */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description EXPECTED_STOCK_REQUIRED (stockOnHand sent without expectedStockOnHand), STOCK_BELOW_RESERVED (stock below the quantity reserved by open orders), or a field that is not accepted (for example `reserved`). PRODUCT_NOT_PRICED: a product on sale needs a price for every available variant (TTW-362) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the inventory.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Variant not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description STOCK_CHANGED: the stock on hand is no longer expectedStockOnHand (a sale or another admin changed it). Body: { code, message, current }. Nothing is written. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminRolesController_myPermissions: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description `{ permissions: string[] }` */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminMediaController_findAll: {
        parameters: {
            query?: {
                page?: number;
                limit?: number;
                status?: "APPROVED" | "FLAGGED" | "PENDING" | "REJECTED";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of media assets */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            /** Format: date-time */
                            createdAt: string;
                            id: string;
                            moderationStatus: "APPROVED" | "FLAGGED" | "PENDING" | "REJECTED";
                            scanStatus: string;
                            status: string;
                        }[];
                        limit: number;
                        page: number;
                        total: number;
                        totalPages: number;
                    };
                };
            };
            /** @description Invalid page, limit or filter */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold moderation.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminMediaController_findOne: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Media asset ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Media asset detail */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold moderation.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminMediaController_updateModeration: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Media asset ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Optional admin notes stored alongside the moderation decision (internal only). Omit to keep the notes already stored; send null to clear them.
                     * @example Contains prohibited text in front-view layer
                     */
                    notes?: string | null;
                    /**
                     * @description Moderation outcome (APPROVED, REJECTED, or FLAGGED)
                     * @enum {string}
                     */
                    status: "APPROVED" | "FLAGGED" | "REJECTED";
                };
            };
        };
        responses: {
            /** @description Moderation status updated */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold moderation.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminModerationAppealsController_list: {
        parameters: {
            query?: {
                page?: number;
                limit?: number;
                status?: "ESCALATED" | "OVERTURNED" | "PENDING" | "UPHELD" | "WITHDRAWN";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of appeals, oldest first, with owner and moderated item ({ items, total, page, limit, totalPages }) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold moderation.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminModerationAppealsController_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Appeal ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Appeal detail */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold moderation.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminModerationAppealsController_resolve: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Appeal ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Optional customer-safe explanation override */
                    customerExplanation?: string;
                    /** @description Reviewer reason, required (TTW-392). Internal: not returned to owners */
                    notes: string;
                    /** @enum {string} */
                    resolution: "OVERTURNED" | "UPHELD";
                    /**
                     * @description When OVERTURNED, optional new outcome (defaults to APPROVED)
                     * @enum {string}
                     */
                    status?: "APPROVED" | "FLAGGED" | "REJECTED";
                };
            };
        };
        responses: {
            /** @description Appeal resolved */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Reviewer independence violation */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminNotificationDeadLettersController_list: {
        parameters: {
            query?: {
                channel?: "EMAIL" | "SLACK" | "SMS";
                eventName?: string;
                ackStatus?: "ACKNOWLEDGED" | "OPEN";
                limit?: string;
                cursor?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold notifications.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminNotificationDeadLettersController_bulkReplay: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    ids: string[];
                    /** @description Operator reason recorded on acknowledgement. */
                    reason: string;
                };
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold notifications.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminNotificationDeadLettersController_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold notifications.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminNotificationDeadLettersController_acknowledge: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    note?: string;
                };
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold notifications.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminNotificationDeadLettersController_replay: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Operator reason recorded on acknowledgement. */
                    reason: string;
                };
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold notifications.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminNotificationRoutesController_findAll: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold notifications.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminNotificationRoutesController_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Handlebars HTML body; omit to use built-in default */
                    emailBodyTemplate?: Record<string, never>;
                    /** @default [] */
                    emailRecipients?: string[];
                    /** @default true */
                    enabled?: boolean;
                    /** @example admin.order.placed */
                    eventKey: string;
                    /** @default default */
                    name?: string;
                    /** @default false */
                    notifyEmail?: boolean;
                    /** @default false */
                    notifySlack?: boolean;
                    /** @default false */
                    notifySms?: boolean;
                    slackWebhookUrl?: Record<string, never>;
                    /** @description Handlebars SMS body; omit to use built-in default */
                    smsBodyTemplate?: Record<string, never>;
                    /** @default [] */
                    smsRecipients?: string[];
                    /** @description Handlebars subject; omit to use built-in default for eventKey */
                    subjectTemplate?: Record<string, never>;
                };
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold notifications.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminNotificationRoutesController_eventCatalog: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold notifications.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminNotificationRoutesController_findOne: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold notifications.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminNotificationRoutesController_remove: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold notifications.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminNotificationRoutesController_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    emailBodyTemplate?: Record<string, never>;
                    emailRecipients?: string[];
                    enabled?: boolean;
                    notifyEmail?: boolean;
                    notifySlack?: boolean;
                    notifySms?: boolean;
                    slackWebhookUrl?: Record<string, never>;
                    smsBodyTemplate?: Record<string, never>;
                    smsRecipients?: string[];
                    subjectTemplate?: Record<string, never>;
                };
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold notifications.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminNotificationsController_broadcastEmail: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    audience: "USER_IDS" | "VERIFIED_CUSTOMERS" | "VERIFIED_CUSTOMERS_AND_ORGANIZERS" | "VERIFIED_ORGANIZERS";
                    /**
                     * @description If true, returns recipient count and sample emails only; no rows queued.
                     * @default false
                     */
                    dryRun?: boolean;
                    /** @description HTML body (sanitized server-side). Use simple markup; scripts removed. */
                    htmlBody: string;
                    /** @example Holiday shipping update */
                    subject: string;
                    /** @description Required when audience is USER_IDS */
                    userIds?: string[];
                };
            };
        };
        responses: {
            /** @description Preview or queued send result */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold notifications.broadcast */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminOrdersController_findAll: {
        parameters: {
            query?: {
                page?: number;
                limit?: number;
                status?: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                /** @description A payment status, or "attention" for every payment that did not succeed */
                payment?: "attention" | "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
                /** @description Only orders that need an admin: payment not succeeded, awaiting payment or cancelled */
                intervention?: boolean;
                /** @description Order id, customer email or name substring */
                q?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of orders, newest first */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            /** Format: date-time */
                            createdAt: string;
                            currency: string;
                            id: string;
                            /** @description Order lines with product and variant summaries */
                            items: {
                                [key: string]: unknown;
                            }[];
                            paymentStatus: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
                            status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                            /** @description Decimal amount */
                            totalAmount: string;
                            user: {
                                email: string;
                                firstName?: string | null;
                                id: string;
                                lastName?: string | null;
                            };
                        }[];
                        limit: number;
                        page: number;
                        total: number;
                        totalPages: number;
                    };
                };
            };
            /** @description Invalid page, limit or filter */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminOrdersController_printFile: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Order item ID */
                itemId: string;
                /** @description Key of the product face */
                viewKey: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The print file (PNG, transparent). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "image/png": string;
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description No such item, face or file (an order placed before TTW-384 has none) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminOrdersController_findOne: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Order ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Order. The shipping snapshot saved when the order was placed is in shipRecipientName, shipPhone, shipLine1, shipLine2, shipCity, shipState, shipPostalCode, shipCountry, shipLandmark and shipInstructions (plain text, may be null). Prefer it over shippingAddress, which is the live address row and can change later. Each item carries `printFiles` (TTW-101): the design as it was when the order was placed (designName, capturedAt, and per side the print area and the layers with position, size and turn), or null when none was recorded. It never follows later edits of the design. Each image layer has `previewPath` (on-screen rendition, admin session) and `originalLinkPath` (GET it to receive a fresh short-lived signed link to the original), plus `file` (mime type, bytes, pixel size, status; null if the file is gone). Each side also has `printFile` (hash and pixel size) and `printFilePath` (TTW-384): the stable path of its print file, a transparent PNG with the design only, cropped to the print area, frozen with the order; null when no file was sent for that side (GET it with the admin session). Admin only: customer order responses never include it. Each item also carries `productPreview` (TTW-305): `photoUrl` (photo of the ordered variant, else a photo shared by all variants, else null) and `views`, one per side of the product, each with `productViewId` and `templateLayers` (from the back: id, blendMode, opacity, imageUrl and tintHex of the ordered colour or null). Match a side of `printFiles` by `productViewId`. Read live from the product, not frozen; empty when the product has no photo or template. `refundOptions` (TTW-329): `allowedReasonCodes` the refund policy accepts for this order, `blockedMessage` saying why there is none (else null), and `requiredAmount`, the full amount of a payment captured after cancellation (else null). The refund route checks every request again. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Order not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminOrdersController_updateStatus: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Order ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    status: "CANCELLED" | "PROCESSING";
                };
            };
        };
        responses: {
            /** @description Order updated */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Order not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminOrderInvoiceController_download: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Order ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The invoice as a PDF file */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/pdf": string;
                };
            };
            /** @description Order not eligible for an invoice */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Order not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Seller details not set up */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminOrdersController_refund: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Order ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Refund amount in major currency (e.g. NGN)
                     * @example 5000
                     */
                    amount: number;
                    /** @description Optional idempotency key so retries reuse the same refund attempt (TTW-013) */
                    idempotencyKey?: string;
                    /** @description Optional free-text note (not used for eligibility) */
                    reason?: string;
                    /**
                     * @description Stable TTW-041 refund reason code (server policy authority; required)
                     * @example DEFECT_OR_NOT_AS_DESCRIBED
                     * @enum {string}
                     */
                    reasonCode: "ADDRESS_FAILURE_PLATFORM" | "ADMIN_GOODWILL" | "CARRIER_LOSS_OR_DAMAGE" | "CHANGE_OF_MIND" | "DEFECT_OR_NOT_AS_DESCRIBED" | "DUPLICATE_OR_PRICING_ERROR" | "LATE_PAYMENT_AFTER_CANCELLATION" | "PRODUCTION_FAILURE";
                };
            };
        };
        responses: {
            /** @description Refund reserved/initiated; financial effects apply on refund.processed */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid amount, missing/illegal reasonCode, or order not refundable (stable TTW-041 code) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Order not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Paystack did not confirm the refund; it is never sent a second time (check the Paystack dashboard) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShipmentsController_listForOrder: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Order ID */
                orderId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Shipments with event history */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Order not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShipmentsController_create: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Order ID */
                orderId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Carrier vocabulary code (no live carrier adapter in v1)
                     * @default MANUAL
                     * @enum {string}
                     */
                    carrierCode: "DHL" | "FEDEX" | "GIG" | "MANUAL" | "NIPOST" | "OTHER" | "UPS";
                    /** @description Optional calendar estimated delivery (ISO-8601) */
                    estimatedDeliveryAt?: string;
                    /** @description Client idempotency key for the READY event */
                    idempotencyKey?: string;
                    privateNotes?: string;
                    serviceCode?: string;
                };
            };
        };
        responses: {
            /** @description Shipment created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Order not eligible */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Order not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Active outbound shipment already exists */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminOrganizerApplicationsController_list: {
        parameters: {
            query?: {
                status?: "APPROVED" | "PENDING" | "REJECTED" | "WITHDRAWN";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Application queue */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold campaigns.review */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminOrganizerApplicationsController_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Application id */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Application detail */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: the admin role does not hold campaigns.review */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminOrganizerApplicationsController_approve: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Application id */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    internalNotes?: string;
                };
            };
        };
        responses: {
            /** @description Application approved */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Self-review blocked */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not pending */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminOrganizerApplicationsController_reject: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Application id */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Customer-safe rejection reason (no internal notes) */
                    customerVisibleReason: string;
                    internalNotes?: string;
                };
            };
        };
        responses: {
            /** @description Application rejected */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Self-review blocked */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not pending */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminPayoutProfilesController_setStatus: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description VERIFIED required for selection. SUSPENDED/REJECTED block payouts. SUPERSEDED is for superseded destinations.
                     * @enum {string}
                     */
                    status: "PENDING_VERIFICATION" | "REJECTED" | "SUPERSEDED" | "SUSPENDED" | "VERIFIED";
                };
            };
        };
        responses: {
            /** @description Updated payout profile */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the payouts.approve permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Profile not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminPayoutRunsController_list: {
        parameters: {
            query?: {
                page?: number;
                limit?: number;
                status?: "APPROVED" | "CANCELLED" | "COMPLETED" | "DRAFT" | "EXECUTING" | "PENDING_APPROVAL";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of payout runs */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            /** Format: date-time */
                            approvedAt?: Record<string, never> | null;
                            /** Format: date-time */
                            cutoffAt?: Record<string, never> | null;
                            /** Format: date-time */
                            executedAt?: Record<string, never> | null;
                            id: string;
                            mode: "AUTO_APPROVAL_REQUIRED" | "AUTO_EXECUTE" | "MANUAL";
                            /** @description Payouts of the run: id, campaignId, amount, status, providerRef */
                            payouts: {
                                [key: string]: unknown;
                            }[];
                            /** Format: date-time */
                            scheduledFor: string;
                            status: "APPROVED" | "CANCELLED" | "COMPLETED" | "DRAFT" | "EXECUTING" | "PENDING_APPROVAL";
                        }[];
                        limit: number;
                        page: number;
                        total: number;
                        totalPages: number;
                    };
                };
            };
            /** @description Invalid page, limit or filter */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the payouts.view permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminPayoutRunsController_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Settlement cutoff (orders paid before this count)
                     * @example 2025-03-15T23:59:59Z
                     */
                    cutoffAt: string;
                    /**
                     * @description MANUAL, AUTO_APPROVAL_REQUIRED, or AUTO_EXECUTE
                     * @enum {string}
                     */
                    mode: "AUTO_APPROVAL_REQUIRED" | "AUTO_EXECUTE" | "MANUAL";
                    /**
                     * @description Scheduled execution time
                     * @example 2025-03-22T00:00:00Z
                     */
                    scheduledFor: string;
                };
            };
        };
        responses: {
            /** @description Payout run created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description No eligible campaigns */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the payouts.prepare permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminPayoutRunsController_retryPayout: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                payoutId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description New payout created and executed; returns the new payout id */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Payout not failed or not in a run */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the payouts.approve permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Payout not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminPayoutRunsController_preview: {
        parameters: {
            query?: {
                /** @description ISO date for settlement cutoff */
                cutoffAt?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Preview with line items and total */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the payouts.view permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminPayoutRunsController_findOne: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The payout run */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the payouts.view permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Run not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminPayoutRunsController_approve: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Run approved */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the payouts.approve permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Run not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminPayoutRunsController_execute: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Execution started or completed */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the payouts.approve permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Run not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminManualPayoutsController_approveManualAdjustment: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Payout ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Approver note */
                    approvalReason?: string;
                };
            };
        };
        responses: {
            /** @description Manual adjustment approved and executed */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not a manual adjustment or wrong status */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the payouts.approve permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Payout not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_findAll: {
        parameters: {
            query?: {
                page?: number;
                limit?: number;
                status?: "ACTIVE" | "ARCHIVED" | "DRAFT";
                /** @description Only products of this category */
                categoryId?: string;
                /** @description Name or slug substring */
                q?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of products */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            /** @description Counts: views, variants */
                            _count: {
                                [key: string]: unknown;
                            };
                            /** @description Category: id, name, slug */
                            category?: {
                                [key: string]: unknown;
                            } | null;
                            description?: string | null;
                            expressProduction: boolean;
                            id: string;
                            isBestSeller: boolean;
                            name: string;
                            slug: string;
                            status: "ACTIVE" | "ARCHIVED" | "DRAFT";
                            thumbnailUrl?: string | null;
                            /** Format: date-time */
                            updatedAt: string;
                        }[];
                        limit: number;
                        page: number;
                        total: number;
                        totalPages: number;
                    };
                };
            };
            /** @description Invalid page, limit or filter */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example prod-cat-1 */
                    categoryId: string;
                    /** @example Soft cotton t-shirt */
                    description?: string;
                    /**
                     * @description Shows the "2-Day Express Production Available" tag on the product card. Display only: it changes no price or delivery time.
                     * @default false
                     * @example true
                     */
                    expressProduction?: boolean;
                    /**
                     * @description Real-life height of the item in millimetres. Admin reference only; does not affect shipping or price.
                     * @example 700
                     */
                    heightMm?: number;
                    /**
                     * @description Shows the "Best Seller" badge on the product card. Set by an admin, not computed from sales.
                     * @default false
                     * @example true
                     */
                    isBestSeller?: boolean;
                    /** @example Classic Cotton Tee */
                    name: string;
                    /** @example 40 */
                    packageHeightMm?: number;
                    /** @example 320 */
                    packageLengthMm?: number;
                    /** @example 240 */
                    packageWidthMm?: number;
                    /** @example classic-cotton-tee */
                    slug?: string;
                    /**
                     * @default DRAFT
                     * @enum {string}
                     */
                    status?: "ACTIVE" | "ARCHIVED" | "DRAFT";
                    /** @example 300 */
                    weightGrams?: number;
                    /**
                     * @description Real-life width of the item in millimetres. Admin reference only; does not affect shipping or price.
                     * @example 500
                     */
                    widthMm?: number;
                };
            };
        };
        responses: {
            /** @description Product created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Shows the "2-Day Express Production Available" tag on the product card. Display only: it changes no price or delivery time. */
                        expressProduction?: boolean;
                        id?: string;
                        /** @description Shows the "Best Seller" badge on the product card. Set by an admin, not computed from sales. */
                        isBestSeller?: boolean;
                        name?: string;
                        slug?: string;
                        status?: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            /** @description Invalid body. Or PRODUCT_NOT_PRICED: a product on sale needs a price for every available variant (TTW-362) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_options: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Product options */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_findOne: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Product ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Product detail with views, layers, and images */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Shows the "2-Day Express Production Available" tag on the product card. Display only: it changes no price or delivery time. */
                        expressProduction?: boolean;
                        id?: string;
                        /** @description Shows the "Best Seller" badge on the product card. Set by an admin, not computed from sales. */
                        isBestSeller?: boolean;
                        name?: string;
                        slug?: string;
                        status?: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Product not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_remove: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Product ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Product deleted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Product not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Product ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example prod-cat-1 */
                    categoryId?: string;
                    /** @example Soft cotton t-shirt */
                    description?: string;
                    /**
                     * @description Shows the "2-Day Express Production Available" tag on the product card. Display only: it changes no price or delivery time.
                     * @example true
                     */
                    expressProduction?: boolean;
                    /**
                     * @description Real-life height of the item in millimetres. Admin reference only; does not affect shipping or price.
                     * @example 700
                     */
                    heightMm?: Record<string, never> | null;
                    /**
                     * @description Shows the "Best Seller" badge on the product card. Set by an admin, not computed from sales.
                     * @example true
                     */
                    isBestSeller?: boolean;
                    /** @example Classic Cotton Tee */
                    name?: string;
                    /** @example 40 */
                    packageHeightMm?: number;
                    /** @example 320 */
                    packageLengthMm?: number;
                    /** @example 240 */
                    packageWidthMm?: number;
                    /** @example classic-cotton-tee */
                    slug?: string;
                    /** @enum {string} */
                    status?: "ACTIVE" | "ARCHIVED" | "DRAFT";
                    /** @example 300 */
                    weightGrams?: number;
                    /**
                     * @description Real-life width of the item in millimetres. Admin reference only; does not affect shipping or price.
                     * @example 500
                     */
                    widthMm?: Record<string, never> | null;
                };
            };
        };
        responses: {
            /** @description Product updated */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Shows the "2-Day Express Production Available" tag on the product card. Display only: it changes no price or delivery time. */
                        expressProduction?: boolean;
                        id?: string;
                        /** @description Shows the "Best Seller" badge on the product card. Set by an admin, not computed from sales. */
                        isBestSeller?: boolean;
                        name?: string;
                        slug?: string;
                        status?: string;
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            /** @description Invalid body. Or PRODUCT_NOT_PRICED: a product on sale needs a price for every available variant (TTW-362) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Product not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_deleteImageRole: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                roleId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_updateImageRole: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                roleId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example product-view-id */
                    productViewId?: string;
                    /** @enum {string} */
                    role?: "GALLERY" | "THUMBNAIL" | "WORKSHOP_TEMPLATE";
                    /** @example 0 */
                    sortOrder?: number;
                };
            };
        };
        responses: {
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_createImage: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                productId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example Front view */
                    altText?: string;
                    /** @example 0 */
                    sortOrder?: number;
                    /**
                     * @description Source URL to import asynchronously
                     * @example https://cdn.example.com/img.png
                     */
                    sourceUrl: string;
                    /** @example variant-id */
                    variantId?: string;
                };
            };
        };
        responses: {
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_uploadImage: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                productId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": {
                    altText?: string;
                    /** Format: binary */
                    file?: string;
                    sortOrder?: number;
                    variantId?: string;
                };
            };
        };
        responses: {
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_deleteImage: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                imageId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_updateImage: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                imageId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example Front view */
                    altText?: string;
                    /** @example media-asset-id */
                    mediaAssetId?: string;
                    /** @example 0 */
                    sortOrder?: number;
                    /** @example variant-id */
                    variantId?: string;
                };
            };
        };
        responses: {
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_createImageRole: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                productId: string;
                imageId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example product-view-id */
                    productViewId?: string;
                    /**
                     * @example THUMBNAIL
                     * @enum {string}
                     */
                    role: "GALLERY" | "THUMBNAIL" | "WORKSHOP_TEMPLATE";
                    /** @example 0 */
                    sortOrder?: number;
                };
            };
        };
        responses: {
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_listOptions: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Product ID */
                productId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_createOption: {
        parameters: {
            query?: {
                /** @description Hash returned in the 409 VARIANT_DATA_LOSS body. Send it to confirm the exact plan that was shown. */
                confirmPlanHash?: string;
            };
            header?: never;
            path: {
                /** @description Product ID */
                productId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Unique per product. `colour` is saved as `color`.
                     * @example size
                     */
                    code: string;
                    /** @example Size */
                    name: string;
                    /** @example 0 */
                    sortOrder?: number;
                };
            };
        };
        responses: {
            /** @description Option created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The product already has an option with this code, or already has a color option */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_deleteOption: {
        parameters: {
            query?: {
                /** @description Hash returned in the 409 VARIANT_DATA_LOSS body. Send it to confirm the exact plan that was shown. */
                confirmPlanHash?: string;
            };
            header?: never;
            path: {
                productId: string;
                /** @description Option ID */
                optionId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description VARIANT_DATA_LOSS: the change would delete or disable variants holding data (prices, stock, tiers, discounts, images), or delete upcharges or template effects. Body: { code, planHash, totals, plan }. Nothing is written. Repeat the request with confirmPlanHash=planHash to confirm. Other 409s: duplicate option code, second color option. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_updateOption: {
        parameters: {
            query?: {
                /** @description Hash returned in the 409 VARIANT_DATA_LOSS body. Send it to confirm the exact plan that was shown. */
                confirmPlanHash?: string;
            };
            header?: never;
            path: {
                productId: string;
                /** @description Option ID */
                optionId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Unique per product. `colour` is saved as `color`.
                     * @example size
                     */
                    code?: string;
                    /** @example Size */
                    name?: string;
                    /** @example 0 */
                    sortOrder?: number;
                };
            };
        };
        responses: {
            /** @description Option updated */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The product already has an option with this code, or already has a color option */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_createOptionValue: {
        parameters: {
            query?: {
                /** @description Hash returned in the 409 VARIANT_DATA_LOSS body. Send it to confirm the exact plan that was shown. */
                confirmPlanHash?: string;
            };
            header?: never;
            path: {
                productId: string;
                /** @description Option ID */
                optionId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example Large */
                    displayName: string;
                    /**
                     * @description Free data of the value. On a color option it must be an object, and `hex`, when present, a hex color code (`#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa`).
                     * @example {
                     *       "hex": "#000000"
                     *     }
                     */
                    metadata?: Record<string, never>;
                    /** @example 0 */
                    sortOrder?: number;
                    /** @example L */
                    valueCode: string;
                };
            };
        };
        responses: {
            /** @description Option value created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid request, such as a bad `metadata.hex` on a color value */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description VARIANT_DATA_LOSS: the change would delete or disable variants holding data (prices, stock, tiers, discounts, images), or delete upcharges or template effects. Body: { code, planHash, totals, plan }. Nothing is written. Repeat the request with confirmPlanHash=planHash to confirm. Other 409s: duplicate option code, second color option. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_deleteOptionValue: {
        parameters: {
            query?: {
                /** @description Hash returned in the 409 VARIANT_DATA_LOSS body. Send it to confirm the exact plan that was shown. */
                confirmPlanHash?: string;
            };
            header?: never;
            path: {
                productId: string;
                /** @description Option value ID */
                valueId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description VARIANT_DATA_LOSS: the change would delete or disable variants holding data (prices, stock, tiers, discounts, images), or delete upcharges or template effects. Body: { code, planHash, totals, plan }. Nothing is written. Repeat the request with confirmPlanHash=planHash to confirm. Other 409s: duplicate option code, second color option. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_updateOptionValue: {
        parameters: {
            query?: {
                /** @description Hash returned in the 409 VARIANT_DATA_LOSS body. Send it to confirm the exact plan that was shown. */
                confirmPlanHash?: string;
            };
            header?: never;
            path: {
                productId: string;
                /** @description Option value ID */
                valueId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example Large */
                    displayName?: string;
                    /**
                     * @description Free data of the value. On a color option it must be an object, and `hex`, when present, a hex color code (`#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa`).
                     * @example {
                     *       "hex": "#000000"
                     *     }
                     */
                    metadata?: Record<string, never>;
                    /** @example 0 */
                    sortOrder?: number;
                    /** @example L */
                    valueCode?: string;
                };
            };
        };
        responses: {
            /** @description Option value updated */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid request, such as a bad `metadata.hex` on a color value */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description VARIANT_DATA_LOSS: the change would delete or disable variants holding data (prices, stock, tiers, discounts, images), or delete upcharges or template effects. Body: { code, planHash, totals, plan }. Nothing is written. Repeat the request with confirmPlanHash=planHash to confirm. Other 409s: duplicate option code, second color option. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_setOptionValueUpcharge: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Product ID */
                productId: string;
                /** @description Option ID */
                optionId: string;
                /** @description Option value ID */
                valueId: string;
                currency: "NGN";
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Extra amount in the currency of the route, at most 2 decimals. Use DELETE to remove the surcharge.
                     * @example 500
                     */
                    amount: number;
                };
            };
        };
        responses: {
            /** @description Upcharge saved */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /**
                         * @description Decimal string with 2 places
                         * @example 500.00
                         */
                        amount: string;
                        /**
                         * @example NGN
                         * @enum {string}
                         */
                        currency: "NGN";
                        /** @description Option the value belongs to */
                        optionId: string;
                        /** @description Option value the upcharge applies to */
                        valueId: string;
                    };
                };
            };
            /** @description Invalid amount or currency */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the pricing.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Option value not found for this product */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_deleteOptionValueUpcharge: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Product ID */
                productId: string;
                /** @description Option ID */
                optionId: string;
                /** @description Option value ID */
                valueId: string;
                currency: "NGN";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Upcharge removed or absent */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid currency */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the pricing.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Option value not found for this product */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_upsertProductPrice: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                productId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example 15000 */
                    amount: number;
                    /** @example 20000 */
                    compareAt?: number;
                    /**
                     * @example NGN
                     * @enum {string}
                     */
                    currency: "NGN";
                };
            };
        };
        responses: {
            /** @description PRODUCT_NOT_PRICED: a product on sale needs a price for every available variant (TTW-362) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the pricing.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_deleteProductPrice: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                priceId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description PRODUCT_NOT_PRICED: a product on sale needs a price for every available variant (TTW-362) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the pricing.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_updateProductPrice: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                priceId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example 15000 */
                    amount?: number;
                    /** @example 20000 */
                    compareAt?: number;
                    /** @enum {string} */
                    currency?: "NGN";
                };
            };
        };
        responses: {
            /** @description PRODUCT_NOT_PRICED: a product on sale needs a price for every available variant (TTW-362) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the pricing.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_listSurcharges: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Product ID */
                productId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Every size upcharge and product-level view surcharge */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        optionValueUpcharges: {
                            /**
                             * @description Decimal string with 2 places
                             * @example 500.00
                             */
                            amount: string;
                            /**
                             * @example NGN
                             * @enum {string}
                             */
                            currency: "NGN";
                            /** @description Option the value belongs to */
                            optionId: string;
                            /** @description Option value the upcharge applies to */
                            valueId: string;
                        }[];
                        /** @description Product-level surcharges only. Variant-level overrides are not editable here. */
                        viewSurcharges: {
                            /**
                             * @description Decimal string with 2 places
                             * @example 1000.00
                             */
                            amount: string;
                            /**
                             * @example NGN
                             * @enum {string}
                             */
                            currency: "NGN";
                            /** @description Product view (front, back, ...) it applies to */
                            viewId: string;
                        }[];
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Product not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_listVariants: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Product ID */
                productId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Variants list */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_enableVariants: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Product ID */
                productId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Set to true to also enable variants that have no own price (they would sell at the base price) or no tracked stock row (unlimited stock). Without it, the request is refused with 409 VARIANTS_NOT_READY and nothing is written. */
                    acknowledgeUnpriced?: boolean;
                    /** @description Variants to enable. Each must belong to the product, be unavailable, have no order or stock history and still have option rows. */
                    variantIds: string[];
                };
            };
        };
        responses: {
            /** @description Variants enabled: { enabled, variantIds } */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description VARIANTS_NOT_ELIGIBLE: an id is unknown, already available, retired, or has an order or stock history */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description VARIANTS_NOT_READY: some variants have no own price or no tracked stock. Body: { code, readyIds, notReady } */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_removeVariant: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Variant ID */
                variantId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Variant deleted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Variant not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_updateVariant: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Variant ID */
                variantId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example true */
                    isAvailable?: boolean;
                    /** @example Small / Red */
                    name?: string;
                    /** @example 40 */
                    packageHeightMm?: number;
                    /** @example 320 */
                    packageLengthMm?: number;
                    /** @example 240 */
                    packageWidthMm?: number;
                    /** @example SKU-TEE-S-RED */
                    sku?: string;
                    /** @example 320 */
                    weightGrams?: number;
                };
            };
        };
        responses: {
            /** @description Variant updated */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description PRODUCT_NOT_PRICED: a product on sale needs a price for every available variant (TTW-362) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Variant not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_upsertVariantPrice: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                variantId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example 16000 */
                    amount: number;
                    /** @example 20000 */
                    compareAt?: number;
                    /**
                     * @example NGN
                     * @enum {string}
                     */
                    currency: "NGN";
                };
            };
        };
        responses: {
            /** @description PRODUCT_NOT_PRICED: a product on sale needs a price for every available variant (TTW-362) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the pricing.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_deleteVariantPrice: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                priceId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description PRODUCT_NOT_PRICED: a product on sale needs a price for every available variant (TTW-362) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the pricing.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_updateVariantPrice: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                priceId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example 16000 */
                    amount?: number;
                    /** @example 20000 */
                    compareAt?: number;
                    /** @enum {string} */
                    currency?: "NGN";
                };
            };
        };
        responses: {
            /** @description PRODUCT_NOT_PRICED: a product on sale needs a price for every available variant (TTW-362) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the pricing.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_createView: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                productId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example Front */
                    displayName: string;
                    /** @example false */
                    isDefault?: boolean;
                    /** @example true */
                    isDesignable?: boolean;
                    /** @example front */
                    key: string;
                    /** @example 0 */
                    sortOrder?: number;
                };
            };
        };
        responses: {
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_deleteView: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                viewId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_updateView: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                viewId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example Front */
                    displayName?: string;
                    /** @example false */
                    isDefault?: boolean;
                    /** @example true */
                    isDesignable?: boolean;
                    /** @example front */
                    key?: string;
                    /** @example 0 */
                    sortOrder?: number;
                };
            };
        };
        responses: {
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_createEffect: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                productId: string;
                viewId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    effectType: "HIDE" | "REPLACE_IMAGE" | "SHOW" | "TINT";
                    /**
                     * @example {
                     *       "opacity": 0.8
                     *     }
                     */
                    meta?: Record<string, never>;
                    /** @example option-id */
                    optionId: string;
                    /** @example option-value-id */
                    optionValueId: string;
                    /** @example replacement-image-id */
                    replacementImageId?: string;
                    /** @example template-layer-id */
                    templateLayerId: string;
                    /** @example #00FF00 */
                    tintHex?: string;
                };
            };
        };
        responses: {
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_deleteEffect: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                effectId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_updateEffect: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                effectId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    effectType?: "HIDE" | "REPLACE_IMAGE" | "SHOW" | "TINT";
                    /**
                     * @example {
                     *       "opacity": 0.8
                     *     }
                     */
                    meta?: Record<string, never>;
                    /** @example option-id */
                    optionId?: string;
                    /** @example option-value-id */
                    optionValueId?: string;
                    /** @example replacement-image-id */
                    replacementImageId?: string;
                    /** @example template-layer-id */
                    templateLayerId?: string;
                    /** @example #00FF00 */
                    tintHex?: string;
                };
            };
        };
        responses: {
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_createLayer: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                productId: string;
                viewId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    blendMode?: "DARKEN" | "LIGHTEN" | "MULTIPLY" | "NORMAL" | "OVERLAY" | "SCREEN";
                    /** @example Base layer */
                    displayName?: string;
                    /** @example image-id */
                    imageId: string;
                    /** @example base */
                    key: string;
                    /**
                     * @example BASE
                     * @enum {string}
                     */
                    layerType: "BASE" | "DETAIL" | "HIGHLIGHT" | "MASK_OVERLAY" | "OUTLINE" | "SHADOW";
                    /**
                     * @example {
                     *       "scale": 1
                     *     }
                     */
                    meta?: Record<string, never>;
                    /** @example 1 */
                    opacity?: number;
                    /** @example 0 */
                    zIndex?: number;
                };
            };
        };
        responses: {
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_deleteLayer: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                layerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_updateLayer: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                layerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    blendMode?: "DARKEN" | "LIGHTEN" | "MULTIPLY" | "NORMAL" | "OVERLAY" | "SCREEN";
                    /** @example Base layer */
                    displayName?: string;
                    /** @example image-id */
                    imageId?: string;
                    /** @example base */
                    key?: string;
                    /** @enum {string} */
                    layerType?: "BASE" | "DETAIL" | "HIGHLIGHT" | "MASK_OVERLAY" | "OUTLINE" | "SHADOW";
                    /**
                     * @example {
                     *       "scale": 1
                     *     }
                     */
                    meta?: Record<string, never>;
                    /** @example 1 */
                    opacity?: number;
                    /** @example 0 */
                    zIndex?: number;
                };
            };
        };
        responses: {
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_upsertPrintArea: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                productId: string;
                viewId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example 0.5 */
                    height: number;
                    /** @example 6 */
                    maxColors?: number;
                    /** @example 5 */
                    maxLayers?: number;
                    /** @example false */
                    rotationAllowed?: boolean;
                    /** @example 0.6 */
                    width: number;
                    /** @example 0.1 */
                    x: number;
                    /** @example 0.2 */
                    y: number;
                };
            };
        };
        responses: {
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_updatePrintArea: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                productId: string;
                viewId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example 0.5 */
                    height?: number;
                    /** @example 6 */
                    maxColors?: number;
                    /** @example 5 */
                    maxLayers?: number;
                    /** @example false */
                    rotationAllowed?: boolean;
                    /** @example 0.6 */
                    width?: number;
                    /** @example 0.1 */
                    x?: number;
                    /** @example 0.2 */
                    y?: number;
                };
            };
        };
        responses: {
            /** @description Missing the catalog.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_setViewSurcharge: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Product ID */
                productId: string;
                /** @description Product view ID */
                viewId: string;
                currency: "NGN";
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Extra amount in the currency of the route, at most 2 decimals. Use DELETE to remove the surcharge.
                     * @example 500
                     */
                    amount: number;
                };
            };
        };
        responses: {
            /** @description Surcharge saved */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /**
                         * @description Decimal string with 2 places
                         * @example 1000.00
                         */
                        amount: string;
                        /**
                         * @example NGN
                         * @enum {string}
                         */
                        currency: "NGN";
                        /** @description Product view (front, back, ...) it applies to */
                        viewId: string;
                    };
                };
            };
            /** @description Invalid amount or currency */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the pricing.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description View not found for this product */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminProductsController_deleteViewSurcharge: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Product ID */
                productId: string;
                /** @description Product view ID */
                viewId: string;
                currency: "NGN";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Surcharge removed or absent */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid currency */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing the pricing.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description View not found for this product */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminReconciliationController_listFindings: {
        parameters: {
            query: {
                status: string;
                runId: string;
                severity: string;
                cursor: string;
                take: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Missing the reconciliation.view permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminReconciliationController_exportFindings: {
        parameters: {
            query: {
                status: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Missing the reconciliation.view permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminReconciliationController_getFinding: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Missing the reconciliation.view permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminReconciliationController_acknowledge: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Missing the reconciliation.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminReconciliationController_requestRepair: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Missing the reconciliation.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminReconciliationController_approveRepair: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Missing the reconciliation.approve permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminReconciliationController_listRuns: {
        parameters: {
            query: {
                kind: string;
                status: string;
                cursor: string;
                take: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Missing the reconciliation.view permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminReconciliationController_triggerInternal: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Missing the reconciliation.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminReconciliationController_triggerProvider: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Missing the reconciliation.manage permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminReconciliationController_getRun: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Missing the reconciliation.view permission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminRefundsController_findAll: {
        parameters: {
            query?: {
                page?: number;
                limit?: number;
                /** @description A refund status, "open" for every refund still in flight (INITIATED, PROCESSING, NEEDS_ATTENTION), or "stuck" for the refunds flagged stuck (needing attention, or in flight for more than the stuck delay, 24 hours by default) */
                status?: "FAILED" | "INITIATED" | "NEEDS_ATTENTION" | "open" | "PROCESSING" | "stuck" | "SUCCEEDED";
                /** @description Order id, provider reference, or customer email or name substring. Two words also match a full name, first name then last name or the reverse ("Ada Obi") */
                q?: string;
                /** @description First day to include, as a Lagos calendar day (YYYY-MM-DD, Africa/Lagos), from 00:00 that day */
                from?: string;
                /** @description Last day to include, as a Lagos calendar day (YYYY-MM-DD, Africa/Lagos), until 23:59:59.999 that day. Must not be before "from". Years 2000 to 2100 only. */
                to?: string;
                /** @description Only the refunds started for this reason code (TTW-369) */
                reasonCode?: "ADDRESS_FAILURE_PLATFORM" | "ADMIN_GOODWILL" | "CARRIER_LOSS_OR_DAMAGE" | "CHANGE_OF_MIND" | "DEFECT_OR_NOT_AS_DESCRIBED" | "DUPLICATE_OR_PRICING_ERROR" | "LATE_PAYMENT_AFTER_CANCELLATION" | "PRODUCTION_FAILURE";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of refunds, newest first */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            /** @description Decimal amount */
                            amount: string;
                            /** Format: date-time */
                            createdAt: string;
                            currency: string;
                            customer: {
                                email: string;
                                firstName?: string | null;
                                id: string;
                                lastName?: string | null;
                            };
                            id: string;
                            /** @description `reason` without its code */
                            note: string | null;
                            /** @description Order the refund belongs to */
                            orderId: string;
                            /** @description Paystack refund reference; null until Paystack has answered (never the internal placeholder) */
                            providerRef: string | null;
                            /** @description Text given when the refund was started: the reason code, then the note (`CODE: note`), or the note alone */
                            reason: string | null;
                            /** @description The reason code of the refund: its own column (TTW-369), or, for older refunds without it, the start of `reason` when that is a known code */
                            reasonCode: string | null;
                            /**
                             * Format: date-time
                             * @description When the provider confirmation was applied; null until then
                             */
                            settledAt: string | null;
                            status: "FAILED" | "INITIATED" | "NEEDS_ATTENTION" | "PROCESSING" | "SUCCEEDED";
                            /** @description True when the refund needs attention, or is still in flight after the stuck delay (24 hours by default). Same rule as the stuck alert and the "stuck" status filter (TTW-370) */
                            stuck: boolean;
                            /** Format: date-time */
                            updatedAt: string;
                        }[];
                        limit: number;
                        page: number;
                        total: number;
                        totalPages: number;
                    };
                };
            };
            /** @description Invalid page, limit or filter */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminRefundsController_findOne: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Refund ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The refund */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Decimal amount */
                        amount: string;
                        /** Format: date-time */
                        createdAt: string;
                        currency: string;
                        customer: {
                            email: string;
                            firstName?: string | null;
                            id: string;
                            lastName?: string | null;
                        };
                        id: string;
                        /** @description `reason` without its code */
                        note: string | null;
                        order: {
                            /** Format: date-time */
                            createdAt: string;
                            currency: string;
                            id: string;
                            paymentStatus: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
                            status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                            /** @description Decimal amount */
                            totalAmount: string;
                        };
                        /** @description Order the refund belongs to */
                        orderId: string;
                        /** @description Up to 20 other refunds of the same order, newest first */
                        otherRefunds: {
                            /** @description Decimal amount */
                            amount: string;
                            /** Format: date-time */
                            createdAt: string;
                            currency: string;
                            id: string;
                            status: "FAILED" | "INITIATED" | "NEEDS_ATTENTION" | "PROCESSING" | "SUCCEEDED";
                        }[];
                        /** @description The captured payment this refund targets, if recorded */
                        payment: {
                            /** @description Decimal amount */
                            amount: string;
                            /** Format: date-time */
                            createdAt: string;
                            currency: string;
                            id: string;
                            providerRef: string | null;
                            status: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
                        } | null;
                        /** @description Paystack refund reference; null until Paystack has answered (never the internal placeholder) */
                        providerRef: string | null;
                        /** @description Text given when the refund was started: the reason code, then the note (`CODE: note`), or the note alone */
                        reason: string | null;
                        /** @description The reason code of the refund: its own column (TTW-369), or, for older refunds without it, the start of `reason` when that is a known code */
                        reasonCode: string | null;
                        /** @description True once Paystack holds the refund (a provider reference exists) */
                        sentToProvider: boolean;
                        /**
                         * Format: date-time
                         * @description When the provider confirmation was applied; null until then
                         */
                        settledAt: string | null;
                        status: "FAILED" | "INITIATED" | "NEEDS_ATTENTION" | "PROCESSING" | "SUCCEEDED";
                        /** @description True when the refund needs attention, or is still in flight after the stuck delay (24 hours by default). Same rule as the stuck alert and the "stuck" status filter (TTW-370) */
                        stuck: boolean;
                        /** Format: date-time */
                        updatedAt: string;
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Refund not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminRolesController_listPage: {
        parameters: {
            query?: {
                page?: number;
                limit?: number;
                /** @description Name substring */
                q?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of roles, system roles first */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            /** @description Admins holding the role */
                            adminCount: number;
                            description: string;
                            id: string;
                            isSystem: boolean;
                            name: string;
                            permissions: string[];
                        }[];
                        limit: number;
                        page: number;
                        total: number;
                        totalPages: number;
                    };
                };
            };
            /** @description Invalid page, limit or filter */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminRolesController_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    description?: string;
                    /** @example Support */
                    name: string;
                    /**
                     * @description Permission codes (see GET /admin/roles/permissions). You can only grant permissions you hold.
                     * @example [
                     *       "admins.invite"
                     *     ]
                     */
                    permissions: string[];
                };
            };
        };
        responses: {
            /** @description Created role */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid body or unknown permission */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing permission, or escalation */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Name already used */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminRolesController_list: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Roles, system roles first */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminRolesController_permissionCatalogue: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description `[{ code, description }]` */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminRolesController_remove: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Role id */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Deleted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing permission or system role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Role not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Role still in use */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminRolesController_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Role id */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    description?: string;
                    name?: string;
                    permissions?: string[];
                };
            };
        };
        responses: {
            /** @description Updated role */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid body or unknown permission */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing permission, system role, or escalation */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Role not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Name used, or last role manager */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShipmentsController_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Shipment ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Shipment */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Shipment not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShipmentsController_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Shipment ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Required with supersedesEventId — audit reason */
                    correctionReason?: string;
                    /** @description Customer-safe exception override (max 500) */
                    customerMessage?: string;
                    /** @enum {string} */
                    exceptionCode?: "ADDRESS_FAILURE" | "CUSTOMER_UNAVAILABLE" | "DAMAGED" | "LATE" | "LOST" | "OTHER";
                    /** @description Idempotency key unique per shipment for this transition */
                    idempotencyKey: string;
                    occurredAt?: string;
                    privateNotes?: string;
                    /** @enum {string} */
                    status: "CANCELLED" | "DELIVERED" | "DISPATCHED" | "EXCEPTION" | "IN_TRANSIT" | "OUT_FOR_DELIVERY";
                    /** @description Required when correcting a prior mistaken event */
                    supersedesEventId?: string;
                    /** @description Required when status is DISPATCHED (and later non-cancel) */
                    trackingNumber?: string;
                    /** @description https URL on the interim allowlist */
                    trackingUrl?: string;
                };
            };
        };
        responses: {
            /** @description Shipment updated */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid transition or evidence */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Shipment not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Conflict (idempotency / tracking) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShippingController_deleteRate: {
        parameters: {
            query?: {
                /** @description Set to true to confirm a change that leaves states without delivery. Without it the API answers 409 SHIPPING_COVERAGE_WOULD_BE_LOST and changes nothing. */
                acknowledgeCoverageLoss?: boolean;
            };
            header?: never;
            path: {
                /** @description Shipping rate ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Rate deleted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The admin does not hold shipping.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Rate not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description SHIPPING_COVERAGE_WOULD_BE_LOST: the change would leave the listed states without delivery */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShippingController_updateRate: {
        parameters: {
            query?: {
                /** @description Set to true to confirm a change that leaves states without delivery. Without it the API answers 409 SHIPPING_COVERAGE_WOULD_BE_LOST and changes nothing. */
                acknowledgeCoverageLoss?: boolean;
            };
            header?: never;
            path: {
                /** @description Shipping rate ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description What the brackets measure. Send null to clear every bracket (flat fee only).
                     * @enum {string|null}
                     */
                    bracketBasis?: "QUANTITY" | "WEIGHT_GRAMS" | null;
                    /** @description The full new list of brackets (replaces the old one). Leave out to keep the current brackets. */
                    brackets?: {
                        /**
                         * @description Fee charged from `minValue`
                         * @example 4000
                         */
                        fee: number;
                        /**
                         * @description Smallest total (grams or items) this bracket applies to, inclusive. Whole number, at least 1.
                         * @example 10
                         */
                        minValue: number;
                    }[];
                    /**
                     * @default NGN
                     * @enum {string}
                     */
                    currency?: "NGN";
                    /** @description ISO date string */
                    effectiveFrom?: Record<string, never>;
                    /** @description ISO date string */
                    effectiveTo?: Record<string, never>;
                    /**
                     * @description Flat fee amount
                     * @example 1500
                     */
                    flatFee?: number;
                    isActive?: boolean;
                    /** @example 5 */
                    maxDeliveryDays?: Record<string, never>;
                    /** @example 2 */
                    minDeliveryDays?: Record<string, never>;
                    /**
                     * @default 100
                     * @example 100
                     */
                    priority?: number;
                    /** @enum {string} */
                    provider?: "INTERNAL";
                    /**
                     * @description Name of the delivery option customers choose (TTW-153). Saved in capitals.
                     * @example EXPRESS
                     */
                    serviceLevel?: string;
                };
            };
        };
        responses: {
            /** @description Rate updated */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The admin does not hold shipping.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Rate not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description SHIPPING_COVERAGE_WOULD_BE_LOST: the change would leave the listed states without delivery */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShippingController_deleteRule: {
        parameters: {
            query?: {
                /** @description Set to true to confirm a change that leaves states without delivery. Without it the API answers 409 SHIPPING_COVERAGE_WOULD_BE_LOST and changes nothing. */
                acknowledgeCoverageLoss?: boolean;
                /** @description Set to true to confirm a change that alters the price of some LGAs (a new LGA exception, or an LGA falling back to its state zone). Without it the API answers 409 SHIPPING_EXCEPTION_NEEDS_CONFIRMATION or SHIPPING_PLACES_WOULD_CHANGE_ZONE with the list, and changes nothing. */
                acknowledgePriceChange?: boolean;
            };
            header?: never;
            path: {
                /** @description Shipping rule ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Rule deleted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The admin does not hold shipping.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Rule not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description SHIPPING_COVERAGE_WOULD_BE_LOST: the change would leave the listed states without delivery. SHIPPING_PLACE_ALREADY_IN_ZONE: another active zone already holds the place (names the zone). SHIPPING_EXCEPTION_NEEDS_CONFIRMATION or SHIPPING_PLACES_WOULD_CHANGE_ZONE: the price of some LGAs changes, send acknowledgePriceChange=true to confirm. SHIPPING_ZONE_NAME_TAKEN: the zone name is already used. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShippingController_updateRule: {
        parameters: {
            query?: {
                /** @description Set to true to confirm a change that leaves states without delivery. Without it the API answers 409 SHIPPING_COVERAGE_WOULD_BE_LOST and changes nothing. */
                acknowledgeCoverageLoss?: boolean;
                /** @description Set to true to confirm a change that alters the price of some LGAs (a new LGA exception, or an LGA falling back to its state zone). Without it the API answers 409 SHIPPING_EXCEPTION_NEEDS_CONFIRMATION or SHIPPING_PLACES_WOULD_CHANGE_ZONE with the list, and changes nothing. */
                acknowledgePriceChange?: boolean;
            };
            header?: never;
            path: {
                /** @description Shipping rule ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description ISO 3166-1 alpha-2 country code. Full-width and lower-case letters are folded to upper-case ASCII; a value that is not a real code is refused with 400.
                     * @example NG
                     */
                    countryCode?: string;
                    isActive?: boolean;
                    /** @example LA */
                    matchContext?: Record<string, never>;
                    /** @enum {string} */
                    matchType?: "ADMIN1" | "ADMIN2" | "CITY" | "POSTAL_CODE" | "POSTAL_PREFIX";
                    /** @example LA */
                    matchValue?: string;
                };
            };
        };
        responses: {
            /** @description Rule updated */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The admin does not hold shipping.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Rule not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description SHIPPING_COVERAGE_WOULD_BE_LOST: the change would leave the listed states without delivery. SHIPPING_PLACE_ALREADY_IN_ZONE: another active zone already holds the place (names the zone). SHIPPING_EXCEPTION_NEEDS_CONFIRMATION or SHIPPING_PLACES_WOULD_CHANGE_ZONE: the price of some LGAs changes, send acknowledgePriceChange=true to confirm. SHIPPING_ZONE_NAME_TAKEN: the zone name is already used. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShippingController_listZones: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description List of zones with legacy areas, generic rules, and rates (each rate carries `offeredAtCheckout`, TTW-153) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShippingController_createZone: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @default true */
                    isActive?: boolean;
                    /** @example Lagos */
                    name: string;
                };
            };
        };
        responses: {
            /** @description Zone created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The admin does not hold shipping.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description SHIPPING_ZONE_NAME_TAKEN: a zone has this name (capitals ignored) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShippingController_listZonesPage: {
        parameters: {
            query?: {
                page?: number;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of zones, ordered by name: `{ items, total, page, limit, totalPages }`. Items have the same shape as `GET /admin/shipping-zones`. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid page or limit */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShippingController_getZone: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Zone ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Zone with legacy areas, generic rules, and rates. Each rate carries `offeredAtCheckout` (TTW-153): true for the rate customers are offered for its service level, which is the active rate with the lowest priority of that level; never set on a deactivated zone). The zone list and the zone update carry the same field. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Zone not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShippingController_deleteZone: {
        parameters: {
            query?: {
                /** @description Set to true to confirm a change that leaves states without delivery. Without it the API answers 409 SHIPPING_COVERAGE_WOULD_BE_LOST and changes nothing. */
                acknowledgeCoverageLoss?: boolean;
                /** @description Set to true to confirm a change that alters the price of some LGAs (a new LGA exception, or an LGA falling back to its state zone). Without it the API answers 409 SHIPPING_EXCEPTION_NEEDS_CONFIRMATION or SHIPPING_PLACES_WOULD_CHANGE_ZONE with the list, and changes nothing. */
                acknowledgePriceChange?: boolean;
            };
            header?: never;
            path: {
                /** @description Zone ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Zone deleted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The admin does not hold shipping.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Zone not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description SHIPPING_COVERAGE_WOULD_BE_LOST: the change would leave the listed states without delivery. SHIPPING_PLACE_ALREADY_IN_ZONE: another active zone already holds the place (names the zone). SHIPPING_EXCEPTION_NEEDS_CONFIRMATION or SHIPPING_PLACES_WOULD_CHANGE_ZONE: the price of some LGAs changes, send acknowledgePriceChange=true to confirm. SHIPPING_ZONE_NAME_TAKEN: the zone name is already used. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShippingController_updateZone: {
        parameters: {
            query?: {
                /** @description Set to true to confirm a change that leaves states without delivery. Without it the API answers 409 SHIPPING_COVERAGE_WOULD_BE_LOST and changes nothing. */
                acknowledgeCoverageLoss?: boolean;
                /** @description Set to true to confirm a change that alters the price of some LGAs (a new LGA exception, or an LGA falling back to its state zone). Without it the API answers 409 SHIPPING_EXCEPTION_NEEDS_CONFIRMATION or SHIPPING_PLACES_WOULD_CHANGE_ZONE with the list, and changes nothing. */
                acknowledgePriceChange?: boolean;
            };
            header?: never;
            path: {
                /** @description Zone ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    isActive?: boolean;
                    name?: string;
                };
            };
        };
        responses: {
            /** @description Zone updated */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The admin does not hold shipping.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Zone not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description SHIPPING_COVERAGE_WOULD_BE_LOST: the change would leave the listed states without delivery. SHIPPING_PLACE_ALREADY_IN_ZONE: another active zone already holds the place (names the zone). SHIPPING_EXCEPTION_NEEDS_CONFIRMATION or SHIPPING_PLACES_WOULD_CHANGE_ZONE: the price of some LGAs changes, send acknowledgePriceChange=true to confirm. SHIPPING_ZONE_NAME_TAKEN: the zone name is already used. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShippingController_listAreas: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Zone ID */
                zoneId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description List of legacy Nigeria areas */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShippingController_createArea: {
        parameters: {
            query?: {
                acknowledgePriceChange?: boolean;
            };
            header?: never;
            path: {
                /** @description Zone ID */
                zoneId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description LGA ID for LGA-specific area; omit for state-wide */
                    lgaId?: Record<string, never>;
                    /**
                     * @description State code (e.g. LA for Lagos)
                     * @example LA
                     */
                    stateCode: string;
                };
            };
        };
        responses: {
            /** @description Area created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid state/LGA */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The admin does not hold shipping.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description SHIPPING_PLACE_ALREADY_IN_ZONE (names the zone that holds the place) or SHIPPING_EXCEPTION_NEEDS_CONFIRMATION (an LGA in another zone than its state: send acknowledgePriceChange=true to confirm) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShippingController_deleteArea: {
        parameters: {
            query?: {
                /** @description Set to true to confirm a change that leaves states without delivery. Without it the API answers 409 SHIPPING_COVERAGE_WOULD_BE_LOST and changes nothing. */
                acknowledgeCoverageLoss?: boolean;
                /** @description Set to true to confirm a change that alters the price of some LGAs (a new LGA exception, or an LGA falling back to its state zone). Without it the API answers 409 SHIPPING_EXCEPTION_NEEDS_CONFIRMATION or SHIPPING_PLACES_WOULD_CHANGE_ZONE with the list, and changes nothing. */
                acknowledgePriceChange?: boolean;
            };
            header?: never;
            path: {
                /** @description Zone ID */
                zoneId: string;
                /** @description Area ID */
                areaId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Area removed with its rule */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The admin does not hold shipping.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Area not found in this zone */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description SHIPPING_COVERAGE_WOULD_BE_LOST: the change would leave the listed states without delivery. SHIPPING_PLACE_ALREADY_IN_ZONE: another active zone already holds the place (names the zone). SHIPPING_EXCEPTION_NEEDS_CONFIRMATION or SHIPPING_PLACES_WOULD_CHANGE_ZONE: the price of some LGAs changes, send acknowledgePriceChange=true to confirm. SHIPPING_ZONE_NAME_TAKEN: the zone name is already used. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShippingController_listRates: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Zone ID */
                zoneId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description List of rates */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShippingController_createRate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Zone ID */
                zoneId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description What the brackets measure. Leave out (or null) for a flat-fee-only rate.
                     * @enum {string|null}
                     */
                    bracketBasis?: "QUANTITY" | "WEIGHT_GRAMS" | null;
                    /** @description Brackets in addition to the flat fee. Requires `bracketBasis`; minimums must be unique. */
                    brackets?: {
                        /**
                         * @description Fee charged from `minValue`
                         * @example 4000
                         */
                        fee: number;
                        /**
                         * @description Smallest total (grams or items) this bracket applies to, inclusive. Whole number, at least 1.
                         * @example 10
                         */
                        minValue: number;
                    }[];
                    /**
                     * @default NGN
                     * @enum {string}
                     */
                    currency?: "NGN";
                    /** @description ISO date string */
                    effectiveFrom?: Record<string, never>;
                    /** @description ISO date string */
                    effectiveTo?: Record<string, never>;
                    /**
                     * @description Flat fee amount
                     * @example 1500
                     */
                    flatFee: number;
                    /** @default true */
                    isActive?: boolean;
                    /** @example 5 */
                    maxDeliveryDays?: Record<string, never>;
                    /** @example 2 */
                    minDeliveryDays?: Record<string, never>;
                    /**
                     * @default 100
                     * @example 100
                     */
                    priority?: number;
                    /** @enum {string} */
                    provider?: "INTERNAL";
                    /**
                     * @description Name of the delivery option customers choose (TTW-153). Saved in capitals; 1 to 30 letters, digits, spaces, "_" or "-".
                     * @default STANDARD
                     * @example EXPRESS
                     */
                    serviceLevel?: string;
                };
            };
        };
        responses: {
            /** @description Rate created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The admin does not hold shipping.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShippingController_listRules: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Zone ID */
                zoneId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description List of shipping rules */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminShippingController_createRule: {
        parameters: {
            query?: {
                acknowledgePriceChange?: boolean;
            };
            header?: never;
            path: {
                /** @description Zone ID */
                zoneId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description ISO 3166-1 alpha-2 country code. Full-width and lower-case letters are folded to upper-case ASCII; a value that is not a real code is refused with 400.
                     * @example NG
                     */
                    countryCode: string;
                    /** @default true */
                    isActive?: boolean;
                    /**
                     * @description Optional context to disambiguate the rule, such as the parent ADMIN1 code for ADMIN2.
                     * @example LA
                     */
                    matchContext?: Record<string, never>;
                    /** @enum {string} */
                    matchType: "ADMIN1" | "ADMIN2" | "CITY" | "POSTAL_CODE" | "POSTAL_PREFIX";
                    /**
                     * @description Canonical match value. For Nigeria ADMIN1 use state code; for ADMIN2 use LGA id or name.
                     * @example LA
                     */
                    matchValue: string;
                };
            };
        };
        responses: {
            /** @description Rule created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid rule input */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The admin does not hold shipping.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description SHIPPING_PLACE_ALREADY_IN_ZONE (names the zone that holds the place) or SHIPPING_EXCEPTION_NEEDS_CONFIRMATION (send acknowledgePriceChange=true to confirm) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminSiteSettingsController_findOne: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Site settings. When no settings exist yet, vatRate is null (never 0) so the admin must enter a rate before saving (TTW-084). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminSiteSettingsController_update: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Auto-retry failed Paystack transfers
                     * @default true
                     */
                    autoRetryFailedPayouts?: boolean;
                    /** @enum {string} */
                    currency?: "NGN";
                    /**
                     * @description Seller address printed on VAT invoices (TTW-108). An empty string clears it.
                     * @example 1 Example Road, Ikeja, Lagos, Nigeria
                     */
                    invoiceSellerAddress?: string;
                    /**
                     * @description Seller legal name printed on VAT invoices (TTW-108). An empty string clears it. Invoices cannot be issued while it is empty.
                     * @example Tamiym Workshop Ltd
                     */
                    invoiceSellerLegalName?: string;
                    /**
                     * @description Seller tax identification number printed on VAT invoices (TTW-108). An empty string clears it.
                     * @example 12345678-0001
                     */
                    invoiceSellerTaxNumber?: string;
                    /**
                     * @description Minimum payout amount in NGN
                     * @example 1000
                     */
                    minimumPayoutAmount?: number;
                    /**
                     * @description Payout cadence in days (e.g. 7 = weekly)
                     * @example 7
                     */
                    payoutCadenceDays?: number;
                    /**
                     * @description Fundraiser payout mode: MANUAL, AUTO_APPROVAL_REQUIRED, AUTO_EXECUTE. AUTO_EXECUTE requires PAYOUT_AUTO_EXECUTE_ENABLED=true (TTW-042).
                     * @enum {string}
                     */
                    payoutMode?: "AUTO_APPROVAL_REQUIRED" | "AUTO_EXECUTE" | "MANUAL";
                    /**
                     * @description Settlement hold days before payout eligibility
                     * @example 7
                     */
                    payoutSettlementHoldDays?: number;
                    /** @default true */
                    pricesIncludeVat?: boolean;
                    /** @default true */
                    vatAppliesToShipping?: boolean;
                    /**
                     * @description VAT rate (e.g. 0.075 for 7.5%). At most 4 decimal places, the stored precision; finer values are rejected rather than rounded (TTW-084).
                     * @example 0.075
                     */
                    vatRate?: number;
                };
            };
        };
        responses: {
            /** @description Updated site settings */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input, AUTO_EXECUTE not allowed, or vatRate missing while site settings do not exist yet */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminUsersController_search: {
        parameters: {
            query?: {
                /** @description Email or name substring */
                q?: string;
                /** @description Max rows (1–100) */
                take?: string;
                /** @description Only return users with this role */
                role?: "ADMIN" | "CUSTOMER" | "ORGANIZER";
                /** @description Leave out users with this role (ignored when role is set) */
                excludeRole?: "ADMIN" | "CUSTOMER" | "ORGANIZER";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Matching users */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid role filter */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminUsersController_listAdmins: {
        parameters: {
            query?: {
                page?: number;
                limit?: number;
                /** @description Email or name substring */
                q?: string;
                status?: "ACTIVE" | "SUSPENDED";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page: `{ items, total, page, limit, totalPages }`. Items have the fields of `GET /admin/users` plus `lastLoginAt` (null when the admin has never signed in) and `mfaEnabled` (true once two-factor authentication is set up). No secret is ever returned. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            adminRole: {
                                id?: string;
                                name?: string;
                            } | null;
                            /** Format: date-time */
                            createdAt: string;
                            email: string;
                            /** Format: date-time */
                            emailVerifiedAt: string | null;
                            firstName: string;
                            id: string;
                            /** Format: date-time */
                            lastLoginAt: string | null;
                            lastName: string;
                            mfaEnabled: boolean;
                            /** @enum {string} */
                            role: "ADMIN";
                            /** @enum {string} */
                            status: "ACTIVE" | "SUSPENDED";
                        }[];
                        limit: number;
                        page: number;
                        total: number;
                        totalPages: number;
                    };
                };
            };
            /** @description Invalid status, page or limit */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminUsersController_deleteAdmin: {
        parameters: {
            query?: {
                /** @description Why this admin account is deleted (kept in the audit log). Optional; 10 to 500 characters when given. */
                reason?: string;
            };
            header?: never;
            path: {
                /** @description Id of the ADMIN account to delete */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Account deleted */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @example true */
                        deleted: boolean;
                    };
                };
            };
            /** @description Invalid reason (shorter than 10 characters); your own account; not an admin account; or the last admin who can sign in */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing `admins.manage`, or the admin holds permissions you do not */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Account not found or already deleted */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The account also holds customer data (orders, campaigns, payouts or designs), or deleting it would leave nobody able to manage roles */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminUserDeletionController_list: {
        parameters: {
            query?: {
                /** @description Email or name substring */
                q?: string;
                page?: number;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            /** @description Why the last scheduled erasure did not finish: OPEN_BUSINESS, LEGAL_HOLD or ERASURE_FAILED */
                            blockedReason: string | null;
                            /** Format: date-time */
                            deletedAt: string;
                            email: string;
                            firstName: string;
                            id: string;
                            lastName: string;
                            previousStatus: "ACTIVE" | "DELETED" | "SUSPENDED";
                            /** Format: date-time */
                            purgeAfter: string;
                            /** @description False once the purge date has passed */
                            restorable: boolean;
                            role: "ADMIN" | "CUSTOMER" | "ORGANIZER";
                        }[];
                        limit: number;
                        page: number;
                        total: number;
                        totalPages: number;
                    };
                };
            };
            /** @description Invalid page or limit */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminUsersController_listPage: {
        parameters: {
            query?: {
                page?: number;
                limit?: number;
                /** @description Email or name substring */
                q?: string;
                role?: "ADMIN" | "CUSTOMER" | "ORGANIZER";
                status?: "ACTIVE" | "SUSPENDED";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page, newest first: `{ items, total, page, limit, totalPages }`. Never contains ADMIN or deleted accounts. Items have the same shape as `GET /admin/users`. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid filter, page or limit */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminUsersController_details: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description User id */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Default address first, then newest */
                        addresses: {
                            addressLine1: string;
                            addressLine2: string | null;
                            city: string;
                            country: string;
                            id: string;
                            isDefault: boolean;
                            landmark: string | null;
                            phone: string | null;
                            postalCode: string | null;
                            recipientName: string | null;
                            state: string;
                        }[];
                        counts: {
                            /** @description Campaigns the account organises */
                            campaigns: number;
                            designs: number;
                            orders: number;
                            /** @description Payouts the account receives */
                            payouts: number;
                        };
                        /** Format: date-time */
                        createdAt: string;
                        email: string;
                        /** Format: date-time */
                        emailVerifiedAt: string | null;
                        firstName: string;
                        id: string;
                        /** Format: date-time */
                        lastLoginAt: string | null;
                        lastName: string;
                        organizerApplication: {
                            /** Format: date-time */
                            createdAt: string;
                            customerVisibleReason: string | null;
                            intendedUse: string;
                            organisationName: string;
                            /** Format: date-time */
                            reviewedAt: string | null;
                            status: "APPROVED" | "PENDING" | "REJECTED" | "WITHDRAWN";
                        } | null;
                        phone: string | null;
                        role: "ADMIN" | "CUSTOMER" | "ORGANIZER";
                        status: "ACTIVE" | "DELETED" | "SUSPENDED";
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unknown id, deleted account or admin account */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminUserDeletionController_remove: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description User id */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    reason: string;
                };
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        deleted: boolean;
                        /**
                         * Format: date-time
                         * @description Until then the account can be restored; after it is erased
                         */
                        purgeAfter: string;
                    };
                };
            };
            /** @description Invalid reason, or your own account */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unknown id, erased account or admin account */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Already deleted, an erasure request is in progress, or open orders, campaigns, payouts or money owed */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminUsersController_resetMfa: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Target ADMIN user id */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description MFA reset */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @example true */
                        reset?: boolean;
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description User not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminUserSuspensionController_reinstate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description User id */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Paused campaigns to restart. Needs `campaigns.review`. */
                    campaignIds?: string[];
                    /** @description Frozen orders to release */
                    orderIds?: string[];
                    reason: string;
                };
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        failed: {
                            id: string;
                            message: string;
                        }[];
                        overview: {
                            /** @description Campaigns in review, active or paused */
                            campaigns: {
                                /** Format: date-time */
                                endDate: string | null;
                                id: string;
                                status: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
                                title: string;
                            }[];
                            /** @description Why an organiser cannot be turned back into a customer (empty when nothing is open) */
                            demotionBlockers: string[];
                            frozen: {
                                campaigns: {
                                    /** Format: date-time */
                                    endDate: string | null;
                                    id: string;
                                    /** @description False once the end date has passed */
                                    resumable: boolean;
                                    status: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
                                    title: string;
                                }[];
                                orders: {
                                    id: string;
                                    /** @enum {string} */
                                    relation: "CAMPAIGN" | "PURCHASE";
                                    status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                                    /** @description Decimal amount in NGN */
                                    totalAmount: string;
                                }[];
                                payouts: {
                                    /** @description Decimal amount in NGN */
                                    amount: string;
                                    campaignTitle: string;
                                    id: string;
                                    /**
                                     * @description SENT: already with Paystack, cannot be recalled
                                     * @enum {string}
                                     */
                                    state: "AWAITING_APPROVAL" | "NOT_SENT" | "SENT";
                                    status: "APPROVED" | "CANCELLED" | "DRAFT" | "FAILED" | "INITIATED" | "PENDING_APPROVAL" | "PROCESSING" | "QUEUED" | "REVERSED" | "SUCCEEDED";
                                }[];
                            };
                            /** @description Paid orders with no parcel on its way yet */
                            orders: {
                                id: string;
                                /** @enum {string} */
                                relation: "CAMPAIGN" | "PURCHASE";
                                status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                                /** @description Decimal amount in NGN */
                                totalAmount: string;
                            }[];
                            payouts: {
                                /** @description Decimal amount in NGN */
                                amount: string;
                                campaignTitle: string;
                                id: string;
                                /**
                                 * @description SENT: already with Paystack, cannot be recalled
                                 * @enum {string}
                                 */
                                state: "AWAITING_APPROVAL" | "NOT_SENT" | "SENT";
                                status: "APPROVED" | "CANCELLED" | "DRAFT" | "FAILED" | "INITIATED" | "PENDING_APPROVAL" | "PROCESSING" | "QUEUED" | "REVERSED" | "SUCCEEDED";
                            }[];
                            suspension: {
                                id: string;
                                orderPolicy: "DELIVER" | "FREEZE";
                                reason: string;
                                /** Format: date-time */
                                suspendedAt: string;
                            } | null;
                            unpaidOrderCount: number;
                        };
                        /** @description Restarted campaign ids */
                        resumed: string[];
                    };
                };
            };
            /** @description Invalid reason or list */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unknown id, deleted account or admin account */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not suspended */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminUserSuspensionController_release: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description User id */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Paused campaigns to restart. Needs `campaigns.review`. */
                    campaignIds?: string[];
                    /** @description Frozen orders to release */
                    orderIds?: string[];
                };
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        failed: {
                            id: string;
                            message: string;
                        }[];
                        overview: {
                            /** @description Campaigns in review, active or paused */
                            campaigns: {
                                /** Format: date-time */
                                endDate: string | null;
                                id: string;
                                status: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
                                title: string;
                            }[];
                            /** @description Why an organiser cannot be turned back into a customer (empty when nothing is open) */
                            demotionBlockers: string[];
                            frozen: {
                                campaigns: {
                                    /** Format: date-time */
                                    endDate: string | null;
                                    id: string;
                                    /** @description False once the end date has passed */
                                    resumable: boolean;
                                    status: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
                                    title: string;
                                }[];
                                orders: {
                                    id: string;
                                    /** @enum {string} */
                                    relation: "CAMPAIGN" | "PURCHASE";
                                    status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                                    /** @description Decimal amount in NGN */
                                    totalAmount: string;
                                }[];
                                payouts: {
                                    /** @description Decimal amount in NGN */
                                    amount: string;
                                    campaignTitle: string;
                                    id: string;
                                    /**
                                     * @description SENT: already with Paystack, cannot be recalled
                                     * @enum {string}
                                     */
                                    state: "AWAITING_APPROVAL" | "NOT_SENT" | "SENT";
                                    status: "APPROVED" | "CANCELLED" | "DRAFT" | "FAILED" | "INITIATED" | "PENDING_APPROVAL" | "PROCESSING" | "QUEUED" | "REVERSED" | "SUCCEEDED";
                                }[];
                            };
                            /** @description Paid orders with no parcel on its way yet */
                            orders: {
                                id: string;
                                /** @enum {string} */
                                relation: "CAMPAIGN" | "PURCHASE";
                                status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                                /** @description Decimal amount in NGN */
                                totalAmount: string;
                            }[];
                            payouts: {
                                /** @description Decimal amount in NGN */
                                amount: string;
                                campaignTitle: string;
                                id: string;
                                /**
                                 * @description SENT: already with Paystack, cannot be recalled
                                 * @enum {string}
                                 */
                                state: "AWAITING_APPROVAL" | "NOT_SENT" | "SENT";
                                status: "APPROVED" | "CANCELLED" | "DRAFT" | "FAILED" | "INITIATED" | "PENDING_APPROVAL" | "PROCESSING" | "QUEUED" | "REVERSED" | "SUCCEEDED";
                            }[];
                            suspension: {
                                id: string;
                                orderPolicy: "DELIVER" | "FREEZE";
                                reason: string;
                                /** Format: date-time */
                                suspendedAt: string;
                            } | null;
                            unpaidOrderCount: number;
                        };
                        /** @description Restarted campaign ids */
                        resumed: string[];
                    };
                };
            };
            /** @description Invalid list */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unknown id, deleted account or admin account */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The account is still suspended */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminUserDeletionController_restore: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description User id */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        restored: boolean;
                        status: "ACTIVE" | "DELETED" | "SUSPENDED";
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description No deleted account with this id */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The account is already erased */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminUsersController_updateRole: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description User id */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Required when granting ORGANIZER (creates an equivalent APPROVED application from CUSTOMER) and when setting CUSTOMER. The ADMIN role is refused with 400: admins are added by invitation. */
                    reason?: string;
                    /** @enum {string} */
                    role: "ADMIN" | "CUSTOMER" | "ORGANIZER";
                };
            };
        };
        responses: {
            /** @description Updated user */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bad request: missing or invalid reason, the ADMIN role (refused: admins are added by invitation, POST /admin/admin-invitations), the ORGANIZER role while fundraising is switched off, or an admin account (refused: delete it with DELETE /admin/users/admins/{id}) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description User not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminUserSuspensionController_suspend: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description User id */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description What happens to already paid, unshipped orders: DELIVER keeps them going, FREEZE stops preparation and shipping. */
                    orderPolicy: "DELIVER" | "FREEZE";
                    reason: string;
                };
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Campaigns in review, active or paused */
                        campaigns: {
                            /** Format: date-time */
                            endDate: string | null;
                            id: string;
                            status: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
                            title: string;
                        }[];
                        /** @description Why an organiser cannot be turned back into a customer (empty when nothing is open) */
                        demotionBlockers: string[];
                        frozen: {
                            campaigns: {
                                /** Format: date-time */
                                endDate: string | null;
                                id: string;
                                /** @description False once the end date has passed */
                                resumable: boolean;
                                status: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
                                title: string;
                            }[];
                            orders: {
                                id: string;
                                /** @enum {string} */
                                relation: "CAMPAIGN" | "PURCHASE";
                                status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                                /** @description Decimal amount in NGN */
                                totalAmount: string;
                            }[];
                            payouts: {
                                /** @description Decimal amount in NGN */
                                amount: string;
                                campaignTitle: string;
                                id: string;
                                /**
                                 * @description SENT: already with Paystack, cannot be recalled
                                 * @enum {string}
                                 */
                                state: "AWAITING_APPROVAL" | "NOT_SENT" | "SENT";
                                status: "APPROVED" | "CANCELLED" | "DRAFT" | "FAILED" | "INITIATED" | "PENDING_APPROVAL" | "PROCESSING" | "QUEUED" | "REVERSED" | "SUCCEEDED";
                            }[];
                        };
                        /** @description Paid orders with no parcel on its way yet */
                        orders: {
                            id: string;
                            /** @enum {string} */
                            relation: "CAMPAIGN" | "PURCHASE";
                            status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                            /** @description Decimal amount in NGN */
                            totalAmount: string;
                        }[];
                        payouts: {
                            /** @description Decimal amount in NGN */
                            amount: string;
                            campaignTitle: string;
                            id: string;
                            /**
                             * @description SENT: already with Paystack, cannot be recalled
                             * @enum {string}
                             */
                            state: "AWAITING_APPROVAL" | "NOT_SENT" | "SENT";
                            status: "APPROVED" | "CANCELLED" | "DRAFT" | "FAILED" | "INITIATED" | "PENDING_APPROVAL" | "PROCESSING" | "QUEUED" | "REVERSED" | "SUCCEEDED";
                        }[];
                        suspension: {
                            id: string;
                            orderPolicy: "DELIVER" | "FREEZE";
                            reason: string;
                            /** Format: date-time */
                            suspendedAt: string;
                        } | null;
                        unpaidOrderCount: number;
                    };
                };
            };
            /** @description Invalid reason or order choice */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unknown id, deleted account or admin account */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Already suspended */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AdminUserSuspensionController_overview: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description User id */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Campaigns in review, active or paused */
                        campaigns: {
                            /** Format: date-time */
                            endDate: string | null;
                            id: string;
                            status: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
                            title: string;
                        }[];
                        /** @description Why an organiser cannot be turned back into a customer (empty when nothing is open) */
                        demotionBlockers: string[];
                        frozen: {
                            campaigns: {
                                /** Format: date-time */
                                endDate: string | null;
                                id: string;
                                /** @description False once the end date has passed */
                                resumable: boolean;
                                status: "ACTIVE" | "DISABLED" | "DRAFT" | "ENDED" | "PAUSED" | "REVIEW";
                                title: string;
                            }[];
                            orders: {
                                id: string;
                                /** @enum {string} */
                                relation: "CAMPAIGN" | "PURCHASE";
                                status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                                /** @description Decimal amount in NGN */
                                totalAmount: string;
                            }[];
                            payouts: {
                                /** @description Decimal amount in NGN */
                                amount: string;
                                campaignTitle: string;
                                id: string;
                                /**
                                 * @description SENT: already with Paystack, cannot be recalled
                                 * @enum {string}
                                 */
                                state: "AWAITING_APPROVAL" | "NOT_SENT" | "SENT";
                                status: "APPROVED" | "CANCELLED" | "DRAFT" | "FAILED" | "INITIATED" | "PENDING_APPROVAL" | "PROCESSING" | "QUEUED" | "REVERSED" | "SUCCEEDED";
                            }[];
                        };
                        /** @description Paid orders with no parcel on its way yet */
                        orders: {
                            id: string;
                            /** @enum {string} */
                            relation: "CAMPAIGN" | "PURCHASE";
                            status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                            /** @description Decimal amount in NGN */
                            totalAmount: string;
                        }[];
                        payouts: {
                            /** @description Decimal amount in NGN */
                            amount: string;
                            campaignTitle: string;
                            id: string;
                            /**
                             * @description SENT: already with Paystack, cannot be recalled
                             * @enum {string}
                             */
                            state: "AWAITING_APPROVAL" | "NOT_SENT" | "SENT";
                            status: "APPROVED" | "CANCELLED" | "DRAFT" | "FAILED" | "INITIATED" | "PENDING_APPROVAL" | "PROCESSING" | "QUEUED" | "REVERSED" | "SUCCEEDED";
                        }[];
                        suspension: {
                            id: string;
                            orderPolicy: "DELIVER" | "FREEZE";
                            reason: string;
                            /** Format: date-time */
                            suspendedAt: string;
                        } | null;
                        unpaidOrderCount: number;
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unknown id, deleted account or admin account */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_acceptAdminInvitation: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description The password for the new admin account. Same strength rules as a password reset.
                     * @example Str0ng!Passw0rd
                     */
                    password: string;
                    /** @description Token from the invitation link. It travels in the URL fragment, which the browser never sends to a server; the admin page reads it and posts it here. */
                    token: string;
                };
            };
        };
        responses: {
            /** @description Account created */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @example Your admin account is ready. Sign in to finish setting up two-factor authentication. */
                        message?: string;
                    };
                };
            };
            /** @description Invalid or expired link (code INVALID_ADMIN_INVITATION), or a password that is not strong enough (validation message) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @example INVALID_ADMIN_INVITATION */
                        code?: string;
                        /** @example This invitation link is invalid or has expired */
                        message?: unknown;
                        /** @example 400 */
                        statusCode?: number;
                    };
                };
            };
            /** @description Too many attempts */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Rate limiter unavailable (fails closed) */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_getAdminEmailChange: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The pending change, never its token */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        pending?: {
                            /** Format: date-time */
                            expiresAt?: string;
                            newEmail?: string;
                        } | null;
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not an admin */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_requestAdminEmailChange: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The current password of the signed-in admin. */
                    currentPassword: string;
                    /**
                     * @description The new sign-in address. It only takes effect once the link sent to it is used.
                     * @example new.address@example.com
                     */
                    newEmail: string;
                    /**
                     * @description A fresh 6-digit code from the admin authenticator app.
                     * @example 123456
                     */
                    totp: string;
                };
            };
        };
        responses: {
            /** @description Request accepted */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: date-time */
                        expiresAt?: string;
                        message?: string;
                    };
                };
            };
            /** @description Invalid address, wrong password or wrong code */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not an admin */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests, or a request was made a moment ago */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_cancelAdminEmailChange: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Cancelled (or nothing was pending) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        cancelled?: boolean;
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not an admin */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_confirmAdminEmailChange: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Token from the confirmation link. It travels in the URL fragment, which the browser never sends to a server; the admin page reads it and posts it here. */
                    token: string;
                };
            };
        };
        responses: {
            /** @description Email changed */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        message?: string;
                    };
                };
            };
            /** @description Invalid or expired link (code INVALID_EMAIL_CHANGE_LINK) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_adminLogin: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example user@example.com */
                    email: string;
                    /** @example password123 */
                    password: string;
                };
            };
        };
        responses: {
            /** @description Password accepted; MFA enrollment or challenge required before session cookies */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        mfa?: {
                            /** @enum {string} */
                            status?: "CHALLENGE_REQUIRED" | "ENROLLMENT_REQUIRED";
                        };
                        /** @description Short-lived JWT (5m); not a session */
                        mfa_token?: string;
                    };
                };
            };
            /** @description Invalid credentials, or role not permitted on this surface */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_adminMfaChallenge: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Short-lived MFA challenge JWT from POST /auth/admin/login (not a session) */
                    mfa_token: string;
                    /**
                     * @description 6-digit TOTP code from the authenticator app
                     * @example 123456
                     */
                    totp: string;
                };
            };
        };
        responses: {
            /** @description Admin session cookies set */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Double-submit CSRF token, also set as the surface CSRF cookie. Send it back in the X-CSRF-Token header on mutating requests. */
                        csrf_token?: string;
                        user?: {
                            email?: string;
                            firstName?: string | null;
                            id?: string;
                            lastName?: string | null;
                            phone?: string | null;
                            /** @enum {string} */
                            role?: "ADMIN";
                            /** @example ACTIVE */
                            status?: string;
                        };
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_adminMfaEnrollConfirm: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Short-lived MFA challenge JWT from POST /auth/admin/login (not a session) */
                    mfa_token: string;
                    /**
                     * @description 6-digit TOTP code from the authenticator app
                     * @example 123456
                     */
                    totp: string;
                };
            };
        };
        responses: {
            /** @description MFA enabled; admin session cookies set */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Double-submit CSRF token, also set as the surface CSRF cookie. Send it back in the X-CSRF-Token header on mutating requests. */
                        csrf_token?: string;
                        user?: {
                            email?: string;
                            firstName?: string | null;
                            id?: string;
                            lastName?: string | null;
                            phone?: string | null;
                            /** @enum {string} */
                            role?: "ADMIN";
                            /** @example ACTIVE */
                            status?: string;
                        };
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_adminMfaEnrollStart: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Short-lived MFA challenge JWT from POST /auth/admin/login (not a session) */
                    mfa_token: string;
                };
            };
        };
        responses: {
            /** @description Pending TOTP secret + recovery codes (plaintext once) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        otpauth_uri?: string;
                        recovery_codes?: string[];
                        secret?: string;
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_adminMfaRecover: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Short-lived MFA challenge JWT from POST /auth/admin/login (not a session) */
                    mfa_token: string;
                    /**
                     * @description Single-use recovery code (XXXX-XXXX)
                     * @example A1B2-C3D4
                     */
                    recovery_code: string;
                };
            };
        };
        responses: {
            /** @description Recovery code consumed; admin session cookies set */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Double-submit CSRF token, also set as the surface CSRF cookie. Send it back in the X-CSRF-Token header on mutating requests. */
                        csrf_token?: string;
                        user?: {
                            email?: string;
                            firstName?: string | null;
                            id?: string;
                            lastName?: string | null;
                            phone?: string | null;
                            /** @enum {string} */
                            role?: "ADMIN";
                            /** @example ACTIVE */
                            status?: string;
                        };
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_changePassword: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Current password */
                    currentPassword: string;
                    /** @example NewPassword123! */
                    newPassword: string;
                };
            };
        };
        responses: {
            /** @description Password changed successfully */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @example Password has been changed successfully */
                        message?: string;
                    };
                };
            };
            /** @description Current password incorrect */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_getCsrfToken: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The session CSRF token */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Double-submit CSRF token, also set as the surface CSRF cookie. Send it back in the X-CSRF-Token header on mutating requests. */
                        csrf_token: string;
                    };
                };
            };
            /** @description No session cookie, or the Origin does not match the cookie surface */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_forgotPassword: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example user@example.com */
                    email: string;
                };
            };
        };
        responses: {
            /** @description If account exists, reset email sent */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @example If an account exists with this email, a password reset link has been sent */
                        message?: string;
                    };
                };
            };
        };
    };
    GoogleOAuthController_googleStart: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    GoogleOAuthController_googleCallback: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_login: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example user@example.com */
                    email: string;
                    /** @example password123 */
                    password: string;
                };
            };
        };
        responses: {
            /** @description Successfully authenticated */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Double-submit CSRF token, also set as the surface CSRF cookie. Send it back in the X-CSRF-Token header on mutating requests. */
                        csrf_token?: string;
                        user?: {
                            email?: string;
                            firstName?: string | null;
                            id?: string;
                            lastName?: string | null;
                            phone?: string | null;
                            /** @enum {string} */
                            role?: "ADMIN" | "CUSTOMER" | "ORGANIZER";
                            /** @example ACTIVE */
                            status?: string;
                        };
                    };
                };
            };
            /** @description Invalid credentials, or role not permitted on this surface */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_logout: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successfully logged out */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @example Logged out successfully */
                        message?: string;
                    };
                };
            };
            /** @description Session surface could not be resolved for the presented cookies */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing/invalid CSRF token or disallowed Origin */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_getMe: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Current user information */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Version of the profile picture (TTW-263). Absent when the user has none. The picture itself is read at GET /users/profile/avatar. */
                        avatarVersion?: string;
                        /** @description Double-submit CSRF token, also set as the surface CSRF cookie. Send it back in the X-CSRF-Token header on mutating requests. Absent for bearer-only callers, which hold no cookie session. */
                        csrf_token?: string;
                        email?: string;
                        /** @description True when the account email is verified (TTW-023). Used by web checkout gates. */
                        emailVerified?: boolean;
                        firstName?: string | null;
                        id?: string;
                        lastName?: string | null;
                        phone?: string | null;
                        /** @enum {string} */
                        role?: "ADMIN" | "CUSTOMER" | "ORGANIZER";
                        /** @description Live AuthSession id bound to this access JWT */
                        sessionId?: string;
                        /** @example ACTIVE */
                        status?: string;
                        /** @enum {string} */
                        surface?: "ADMIN" | "CUSTOMER";
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_refresh: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description New access and refresh tokens issued */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Double-submit CSRF token, also set as the surface CSRF cookie. Send it back in the X-CSRF-Token header on mutating requests. */
                        csrf_token?: string;
                        user?: {
                            email?: string;
                            firstName?: string | null;
                            id?: string;
                            lastName?: string | null;
                            phone?: string | null;
                            /** @enum {string} */
                            role?: "ADMIN" | "CUSTOMER" | "ORGANIZER";
                            /** @example ACTIVE */
                            status?: string;
                        };
                    };
                };
            };
            /** @description Invalid or expired refresh token */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing/invalid CSRF token or disallowed Origin */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many refresh attempts */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_register: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example user@example.com */
                    email: string;
                    /** @example John */
                    firstName: string;
                    /** @example Doe */
                    lastName: string;
                    /** @example password123 */
                    password: string;
                    /** @example +2348012345678 */
                    phone?: string;
                };
            };
        };
        responses: {
            /** @description User successfully registered */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Double-submit CSRF token, also set as the surface CSRF cookie. Send it back in the X-CSRF-Token header on mutating requests. */
                        csrf_token?: string;
                        user?: {
                            /** Format: date-time */
                            createdAt?: string;
                            email?: string;
                            firstName?: string | null;
                            id?: string;
                            lastName?: string | null;
                            phone?: string | null;
                            /** @enum {string} */
                            role?: "ADMIN" | "CUSTOMER" | "ORGANIZER";
                            /** @example ACTIVE */
                            status?: string;
                            /** Format: date-time */
                            updatedAt?: string;
                        };
                    };
                };
            };
            /** @description Invalid input data */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Email already exists */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_registerResend: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa */
                    signupToken: string;
                };
            };
        };
        responses: {
            /** @description A new code has been sent if the sign-up can take one. Unknown tokens, the 60 s cooldown and the hourly cap all get this same answer */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        message?: string;
                    };
                };
            };
            /** @description Rate limit (per sign-up token and per IP) */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Rate limiter unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_registerStart: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example user@example.com */
                    email: string;
                    /** @example John */
                    firstName: string;
                    /** @example Doe */
                    lastName: string;
                    /** @example password123 */
                    password: string;
                    /** @example +2348012345678 */
                    phone?: string;
                };
            };
        };
        responses: {
            /** @description A code has been sent if the details can be used */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        message?: string;
                        /** @example aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa */
                        signupToken?: string;
                    };
                };
            };
            /** @description Invalid input data */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Rate limiter unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_registerVerify: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Six-digit code from the email
                     * @example 123456
                     */
                    code: string;
                    /**
                     * @description Token returned by `register/start`; binds this browser to the sign-up
                     * @example aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
                     */
                    signupToken: string;
                };
            };
        };
        responses: {
            /** @description Account created and signed in (customer cookies set) */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Double-submit CSRF token, also set as the surface CSRF cookie. Send it back in the X-CSRF-Token header on mutating requests. */
                        csrf_token?: string;
                        user?: Record<string, never>;
                    };
                };
            };
            /** @description Invalid or expired code (the same answer for wrong, expired, locked, unknown and reused) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Rate limiter unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_resendVerification: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example user@example.com */
                    email: string;
                };
            };
        };
        responses: {
            /** @description If account exists, verification email sent */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @example If an account exists with this email, a verification link has been sent */
                        message?: string;
                    };
                };
            };
        };
    };
    AuthController_resetPassword: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example NewPassword123! */
                    newPassword: string;
                    /** @description Token from password reset email link */
                    token: string;
                };
            };
        };
        responses: {
            /** @description Password reset successfully */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @example Password has been reset successfully */
                        message?: string;
                    };
                };
            };
            /** @description Invalid or expired token (code INVALID_RESET_TOKEN), or a password that is not strong enough (validation message) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @example INVALID_RESET_TOKEN */
                        code?: string;
                        /** @example Invalid or expired reset token */
                        message?: unknown;
                        /** @example 400 */
                        statusCode?: number;
                    };
                };
            };
        };
    };
    AuthController_listSessions: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Active sessions (metadata only) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        authSurface?: "ADMIN" | "CUSTOMER";
                        /** Format: date-time */
                        createdAt?: string;
                        /** @description True when this row is the session for the present access JWT */
                        current?: boolean;
                        deviceLabel?: string | null;
                        /** Format: date-time */
                        expiresAt?: string;
                        id?: string;
                        /** Format: date-time */
                        lastSeenAt?: string;
                    }[];
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_revokeAllSessions: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description All sessions revoked */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @example All sessions revoked */
                        message?: string;
                        revoked?: number;
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_revokeSession: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description AuthSession id */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Session revoked */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @example Session revoked */
                        message?: string;
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Session not found for this user */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AuthController_verifyEmail: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Email verification token
                     * @example clx...
                     */
                    token: string;
                };
            };
        };
        responses: {
            /** @description Email verified successfully */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @example Email verified successfully */
                        message?: string;
                    };
                };
            };
            /** @description Invalid or expired token */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    BanksController_listBanks: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description List of banks with code and name */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    BanksController_resolveAccount: {
        parameters: {
            query: {
                accountNumber: string;
                bankCode: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Resolved account name */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Account not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    CampaignsController_findAll: {
        parameters: {
            query?: {
                page?: number;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of my campaigns */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            /** Format: date-time */
                            createdAt: string;
                            id: string;
                            slug: string;
                            status: string;
                            title: string;
                        }[];
                        limit: number;
                        page: number;
                        total: number;
                        totalPages: number;
                    };
                };
            };
            /** @description Invalid page or limit */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    CampaignsController_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example Raising funds for our school */
                    description?: string;
                    /** @example 2025-02-28T23:59:59Z */
                    endDate?: string;
                    /** @example 500000 */
                    goalAmount?: number;
                    /** @example school-fundraiser-2025 */
                    slug?: string;
                    /** @example 2025-02-01T00:00:00Z */
                    startDate?: string;
                    /** @example Our story... */
                    story?: string;
                    /** @example School Fundraiser 2025 */
                    title: string;
                };
            };
        };
        responses: {
            /** @description Campaign created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden: ORGANIZER or ADMIN only */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Slug already exists */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    CampaignsController_summary: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        currency: string;
                        total: number;
                        /** @description Sum of the amounts raised, in `currency` */
                        totalRaised: number;
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    CampaignsController_findOne: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Campaign ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Owner campaign detail */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    CampaignsController_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Campaign ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example Raising funds for our school */
                    description?: Record<string, never>;
                    /** @example 2025-02-28T23:59:59Z */
                    endDate?: Record<string, never> | null;
                    /**
                     * @description Expected draftRevision; stale values yield 409 CAMPAIGN_STALE_REVISION
                     * @example 1
                     */
                    expectedRevision: number;
                    /**
                     * @description Goal in NGN major units; omit or null to clear
                     * @example 500000
                     */
                    goalAmount?: Record<string, never> | null;
                    /** @example school-fundraiser-2025 */
                    slug?: string;
                    /** @example 2025-02-01T00:00:00Z */
                    startDate?: Record<string, never> | null;
                    /** @example Our story... */
                    story?: Record<string, never>;
                    /** @example School Fundraiser 2025 */
                    title?: string;
                };
            };
        };
        responses: {
            /** @description Campaign updated */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input / not DRAFT */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Stale revision (CAMPAIGN_STALE_REVISION) or slug taken */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    CampaignsController_addOffer: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Campaign ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example design-1 */
                    designId: string;
                    /**
                     * @description Expected draftRevision; stale values yield 409 CAMPAIGN_STALE_REVISION
                     * @example 1
                     */
                    expectedRevision: number;
                    /**
                     * @description Selling price in NGN major units (≥ current server floor)
                     * @example 15000
                     */
                    price: number;
                    /** @example prod-1 */
                    productId: string;
                };
            };
        };
        responses: {
            /** @description Offer added; returns owner detail */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation / floor / ownership failure */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Stale revision or duplicate offer */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    CampaignsController_removeOffer: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Campaign ID */
                id: string;
                /** @description Campaign product (offer) ID */
                offerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Expected draftRevision; stale values yield 409 CAMPAIGN_STALE_REVISION
                     * @example 1
                     */
                    expectedRevision: number;
                };
            };
        };
        responses: {
            /** @description Offer removed; returns owner detail */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Offer not found / not DRAFT */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Stale revision */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    CampaignsController_updateOffer: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Campaign ID */
                id: string;
                /** @description Campaign product (offer) ID */
                offerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example design-2 */
                    designId?: string;
                    /**
                     * @description Expected draftRevision; stale values yield 409 CAMPAIGN_STALE_REVISION
                     * @example 1
                     */
                    expectedRevision: number;
                    /**
                     * @description Selling price in NGN major units (≥ current server floor)
                     * @example 16000
                     */
                    price?: number;
                };
            };
        };
        responses: {
            /** @description Offer updated; returns owner detail */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation failure */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Stale revision or duplicate offer */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    CampaignsController_getCampaignOrders: {
        parameters: {
            query?: {
                page?: number;
                limit?: number;
            };
            header?: never;
            path: {
                /** @description Campaign ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of the campaign orders, newest first, with the total and the sales summary of the whole campaign. No buyer identity, contact or delivery area. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            /** Format: date-time */
                            cancelledAt: string | null;
                            /** Format: date-time */
                            createdAt: string;
                            /** @example NGN */
                            currency: string;
                            /** @example 0 */
                            discountAmount: string;
                            /** Format: date-time */
                            expiresAt: string | null;
                            /** @example order-1 */
                            id: string;
                            items: {
                                designId: string | null;
                                /** @example item-1 */
                                id: string;
                                /** @description What the order cost the organiser to produce, per unit */
                                organizerCostBasis: string | null;
                                product: {
                                    /** @example prod-1 */
                                    id: string;
                                    /** @example Classic Tee */
                                    name: string;
                                    /** @example classic-tee */
                                    slug: string;
                                };
                                /** @example prod-1 */
                                productId: string;
                                /** @example 2 */
                                quantity: number;
                                /** @example 7500 */
                                unitBasePrice: string;
                                /** @example 0 */
                                unitDiscountAmount: string;
                                /**
                                 * @description Decimal amount as a string, without trailing zeros
                                 * @example 8000
                                 */
                                unitFinalPrice: string;
                                /** @example 500 */
                                unitViewSurcharge: string;
                                variant: {
                                    /** @example var-1 */
                                    id: string;
                                    /** @example Black / L */
                                    name: string;
                                    /** @example TEE-BLK-L */
                                    sku: string;
                                };
                                /** @example var-1 */
                                variantId: string;
                            }[];
                            /** @example SUCCEEDED */
                            paymentStatus: string;
                            /** @example 1500 */
                            shippingFee: string;
                            /** @example PAID */
                            status: string;
                            /** @example 16000 */
                            subtotalAmount: string;
                            /** @example 17500 */
                            totalAmount: string;
                            /** Format: date-time */
                            updatedAt: string;
                        }[];
                        /** @example 20 */
                        limit: number;
                        /** @example 1 */
                        page: number;
                        summary: {
                            /** @example NGN */
                            currency: string;
                            /** @example 77 */
                            itemsSold: number;
                            /**
                             * @description Paid orders, refunded and cancelled ones left out
                             * @example 30
                             */
                            paidOrders: number;
                            /** @example 480000 */
                            paidTotal: string;
                        };
                        /**
                         * @description All orders of the campaign
                         * @example 45
                         */
                        total: number;
                        /** @example 3 */
                        totalPages: number;
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    CampaignsController_createCampaignOrder: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Campaign ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example Please pack the two hoodies separately */
                    customerNote?: string | null;
                    /**
                     * @description Discount code (TTW-096), priced again when the order is created. See the quote request.
                     * @example SAVE10
                     */
                    discountCode?: string;
                    idempotencyKey?: string;
                    items: {
                        /** @example campaign-1 */
                        campaignId?: string;
                        /** @example design-1 */
                        designId?: string;
                        /** @example 2 */
                        quantity: number;
                        /** @example var-1 */
                        variantId: string;
                    }[];
                    /**
                     * @description Delivery option the customer chose, among the `shippingOptions` of a quote. Left out: STANDARD when the zone offers it, else its cheapest option. Refused with 409 SHIPPING_SERVICE_LEVEL_NOT_OFFERED when the zone does not offer it.
                     * @example EXPRESS
                     */
                    serviceLevel?: string;
                    /** @example addr-1 */
                    shippingAddressId: string;
                };
            };
        };
        responses: {
            /** @description Order created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input or insufficient stock. SHIPPING_ADDRESS_NOT_COVERED — the delivery address matches no shipping zone, or its zone has no active rate (TTW-086); nothing is created, correct the address and retry. ADDRESS_STATE_NOT_DELIVERABLE — the saved address is in a state or LGA we no longer deliver to (TTW-217); orders already created are not affected. ADDRESS_LGA_REQUIRED — the saved address is in a Nigerian state that has LGAs but names none (TTW-221); the customer chooses an LGA and retries. PRODUCT_NOT_AVAILABLE — a line is for a product that is not active, draft or archived (TTW-275); nothing is created, the customer removes that line. VARIANT_NOT_FOUND / VARIANT_NOT_AVAILABLE — a line names a variant that no longer exists or is switched off (TTW-299); the body carries its `variantId`, nothing is created, the customer removes that line. DESIGN_REJECTED — a design on one of the lines was rejected by moderation and no person has approved it since (TTW-286); nothing is created, the customer removes that line. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden — EMAIL_NOT_VERIFIED when the account must verify before ordering */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description IDEMPOTENCY_KEY_REUSED — the idempotency key already belongs to a standard order or another campaign. IDEMPOTENCY_KEY_PAYLOAD_MISMATCH — the key was already used with different content (lines, saved delivery address, order note, delivery option); use a new key. A key already used for the same request on this campaign returns that order (201). SHIPPING_SERVICE_LEVEL_NOT_OFFERED — the `serviceLevel` the customer chose is not offered for this address (no active rate of that service level in the zone, or an admin switched it off, TTW-153); nothing is created, review the quote again and choose among its `shippingOptions`. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Pricing unavailable: site settings are not configured (TTW-084) */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    CampaignsController_quoteCampaignOrder: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Campaign ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Discount code (TTW-096). A discount that has a code applies only when its code is sent. Case and surrounding spaces are ignored. Refused with `DISCOUNT_CODE_INVALID`, `DISCOUNT_MINIMUM_NOT_MET` or `DISCOUNT_EXHAUSTED` when it cannot apply.
                     * @example SAVE10
                     */
                    discountCode?: string;
                    items: {
                        /** @example campaign-1 */
                        campaignId?: string;
                        /** @example design-1 */
                        designId?: string;
                        /** @example 2 */
                        quantity: number;
                        /** @example var-1 */
                        variantId: string;
                    }[];
                    /**
                     * @description Delivery option the customer chose, among the `shippingOptions` of a quote. Left out: STANDARD when the zone offers it, else its cheapest option. Refused with 409 SHIPPING_SERVICE_LEVEL_NOT_OFFERED when the zone does not offer it.
                     * @example EXPRESS
                     */
                    serviceLevel?: string;
                    /**
                     * @description Address ID for shipping zone lookup
                     * @example addr-1
                     */
                    shippingAddressId: string;
                };
            };
        };
        responses: {
            /** @description Quote with line items, shipping, VAT, and total. `shippingOptions` lists every delivery option of the zone (one per service level: fee, delivery days, which one is selected); `shippingFee` and the totals are those of the selected option. Send `serviceLevel` to choose one (TTW-153). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /**
                         * @description Every discount applied (TTW-096), in cascade order (variant, product, order), with the amount each took off. Empty when none applied.
                         * @example [
                         *       {
                         *         "amountApplied": 500,
                         *         "discountId": "clx0discount"
                         *       }
                         *     ]
                         */
                        appliedDiscounts: {
                            amountApplied: number;
                            discountId: string;
                        }[];
                        /** @example NGN */
                        currency: string;
                        /** @example 0 */
                        discountAmount: number;
                        /** @description One entry per quoted line, with the server unit price and the line total. */
                        items: {
                            [key: string]: unknown;
                        }[];
                        /** @description How the selected delivery option was priced (rate, bracket, destination); frozen on the order. */
                        shippingBreakdown: {
                            [key: string]: unknown;
                        } | null;
                        /**
                         * @description Delivery fee of the selected delivery option.
                         * @example 1500
                         */
                        shippingFee: number;
                        /** @description Every delivery option of the zone, one per service level (TTW-153). */
                        shippingOptions: {
                            /** @example NGN */
                            currency: string;
                            /**
                             * @description Delivery fee of this option, in the quote currency.
                             * @example 4000
                             */
                            fee: number;
                            /** @description True for the option the totals of this quote are computed with. */
                            isSelected: boolean;
                            /** @example 2 */
                            maxDeliveryDays: number | null;
                            /** @example 1 */
                            minDeliveryDays: number | null;
                            /**
                             * @description Service level name, in capitals. Send it as `serviceLevel` to choose this option.
                             * @example EXPRESS
                             */
                            serviceLevel: string;
                        }[];
                        /** @example 5000 */
                        subtotalAmount: number;
                        /** @example 6500 */
                        totalAmount: number;
                        /** @example 0 */
                        vatAmount: number;
                    };
                };
            };
            /** @description Invalid input or address. SHIPPING_ADDRESS_NOT_COVERED — the delivery address matches no shipping zone, or its zone has no active rate (TTW-086); nothing is created, correct the address and retry. ADDRESS_STATE_NOT_DELIVERABLE — the saved address is in a state or LGA we no longer deliver to (TTW-217); orders already created are not affected. ADDRESS_LGA_REQUIRED — the saved address is in a Nigerian state that has LGAs but names none (TTW-221); the customer chooses an LGA and retries. PRODUCT_NOT_AVAILABLE — a line is for a product that is not active, draft or archived (TTW-275); nothing is created, the customer removes that line. VARIANT_NOT_FOUND / VARIANT_NOT_AVAILABLE — a line names a variant that no longer exists or is switched off (TTW-299); the body carries its `variantId`, nothing is created, the customer removes that line. DESIGN_REJECTED — a design on one of the lines was rejected by moderation and no person has approved it since (TTW-286); nothing is created, the customer removes that line. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description SHIPPING_SERVICE_LEVEL_NOT_OFFERED — the `serviceLevel` the customer chose is not offered for this address (no active rate of that service level in the zone, or an admin switched it off, TTW-153); nothing is created, review the quote again and choose among its `shippingOptions`. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Pricing unavailable: site settings are not configured (TTW-084) */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    CampaignsController_preview: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Campaign ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Draft preview payload */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    CampaignsController_priceGuidance: {
        parameters: {
            query: {
                productId: string;
                designId: string;
            };
            header?: never;
            path: {
                /** @description Campaign ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Currency + minimumPrice + guidance */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid product/design */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    CampaignsController_addProduct: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Campaign ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example design-1 */
                    designId?: string;
                    /**
                     * @description Campaign selling price (NGN)
                     * @example 15000
                     */
                    price?: number;
                    /** @example prod-1 */
                    productId: string;
                };
            };
        };
        responses: {
            /** @description Product added */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    CampaignsController_submitForReview: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Campaign ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Campaign submitted for review or auto-rejected */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not in DRAFT status, or readiness blockers (stable CAMPAIGN_READINESS_* codes) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    CategoriesController_findAll: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description List of categories */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: date-time */
                        createdAt?: string;
                        description?: string | null;
                        id?: string;
                        name?: string;
                        slug?: string;
                        /** Format: date-time */
                        updatedAt?: string;
                    }[];
                };
            };
        };
    };
    CategoriesController_findOne: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Category ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Category with products */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: date-time */
                        createdAt?: string;
                        description?: string | null;
                        id?: string;
                        name?: string;
                        products?: {
                            id?: string;
                            name?: string;
                            slug?: string;
                            status?: string;
                        }[];
                        slug?: string;
                        /** Format: date-time */
                        updatedAt?: string;
                    };
                };
            };
            /** @description Category not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    DesignAssetsController_upload: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": {
                    /** Format: binary */
                    file?: string;
                };
            };
        };
        responses: {
            /** @description Asset upload initiated */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        designAssetId?: string;
                        /** @example pending */
                        status?: string;
                    };
                };
            };
            /** @description Missing or unsupported file */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    DesignAssetsController_file: {
        parameters: {
            query?: {
                /** @description Which rendition to read. Defaults to the original. */
                variant?: "display" | "original" | "thumb";
            };
            header?: never;
            path: {
                /** @description Design asset id */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The image (PNG, JPEG or WebP). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "image/*": string;
                };
            };
            /** @description Unknown variant */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unknown file, file owned by someone else, file not usable (infected, rejected, failed) or rendition not ready */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    DesignAssetsController_link: {
        parameters: {
            query?: {
                /** @description Which rendition to link. Defaults to the original. */
                variant?: "display" | "original" | "thumb";
            };
            header?: never;
            path: {
                /** @description Design asset id */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Signed link and its lifetime */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @example 300 */
                        expiresInSeconds: number;
                        url: string;
                    };
                };
            };
            /** @description Unknown variant */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unknown file, file owned by someone else, file not usable (infected, rejected, failed) or rendition not ready */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    DesignsController_findAll: {
        parameters: {
            query?: {
                page?: number;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of my designs */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            id: string;
                            name: string;
                            productId: string;
                            /** Format: date-time */
                            updatedAt: string;
                        }[];
                        limit: number;
                        page: number;
                        total: number;
                        totalPages: number;
                    };
                };
            };
            /** @description Invalid page or limit */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    DesignsController_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Structured design data (version, views, layers per view)
                     * @example {
                     *       "productId": "prod-1",
                     *       "version": 1,
                     *       "views": {}
                     *     }
                     */
                    designData: Record<string, never>;
                    /** @example My Tee Design */
                    name: string;
                    /** @example prod-1 */
                    productId: string;
                };
            };
        };
        responses: {
            /** @description Design created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input, product not found, or design content refused (TTW-100). Content errors carry a stable `code`: DESIGN_TOO_LARGE, DESIGN_STRUCTURE_INVALID, DESIGN_FIELD_NOT_ALLOWED, DESIGN_FIELD_VALUE_INVALID, DESIGN_OBJECT_TYPE_NOT_ALLOWED, DESIGN_IMAGE_EXTERNAL, DESIGN_IMAGE_ASSET_MISSING, DESIGN_ASSET_NOT_FOUND, DESIGN_ASSET_NOT_READY, DESIGN_ASSET_NOT_APPROVED. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    DesignsController_options: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        id: string;
                        moderationStatus: string;
                        name: string;
                        productId: string;
                    }[];
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    DesignsController_findOne: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Design ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Design, with `moderation`: for a rejected or flagged design (or one whose appeal was resolved), the decision id to appeal, the customer-safe reason, the appeal deadline and the latest appeal; null otherwise */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Design not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    DesignsController_remove: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Design ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Design deleted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Design not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    DesignsController_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Design ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Structured design data (version, views, layers per view) */
                    designData?: Record<string, never>;
                    /** @example My Tee Design */
                    name?: string;
                };
            };
        };
        responses: {
            /** @description Design updated */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input or design content refused (TTW-100). Content errors carry a stable `code`, the same as on create. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Design not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    DesignsController_duplicate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Design ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Duplicated design */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Design not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    DesignsController_printFileStatus: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Design ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Faces with artwork and the state of their print file */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        faces?: {
                            current?: boolean;
                            /** @example front */
                            viewKey?: string;
                        }[];
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not the owner of the design */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Design not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    DesignsController_uploadPrintFile: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Design ID */
                id: string;
                /** @description Key of the product face */
                viewKey: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": {
                    /**
                     * Format: date-time
                     * @description The `updatedAt` of the design the picture was drawn from. A newer save answers 409.
                     */
                    designUpdatedAt: string;
                    /** Format: binary */
                    file: string;
                };
            };
        };
        responses: {
            /** @description Print file stored */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @example 1000 */
                        height?: number;
                        /** @example front */
                        viewKey?: string;
                        /** @example 1200 */
                        width?: number;
                    };
                };
            };
            /** @description Not a PNG, too large, unknown face, missing designUpdatedAt, or refused by the screening */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not the owner of the design */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Design not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The design was saved again since the file was drawn */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many uploads, try again shortly */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    DesignsController_share: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Design ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @default 7
                     * @enum {number}
                     */
                    ttlDays?: 1 | 30 | 7;
                };
            };
        };
        responses: {
            /** @description Share link created (plaintext token returned once) */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Disallowed TTL or moderation state */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Design not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    DesignsController_listShareLinks: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Design ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    DesignsController_revokeShareLink: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                linkId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    DesignsController_thumbnail: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Design ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The thumbnail (WebP). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "image/webp": string;
                };
            };
            /** @description Unknown design, no thumbnail, or a design that is not APPROVED for a reader who is neither its owner nor an admin */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    DesignsController_uploadThumbnail: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Design ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": {
                    /** Format: binary */
                    thumbnail?: string;
                };
            };
        };
        responses: {
            /** @description Thumbnail uploaded */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /**
                         * @description API path (relative to the API base) of the thumbnail
                         * @example /designs/design-id/thumbnail
                         */
                        thumbnailUrl?: string;
                    };
                };
            };
            /** @description Invalid file or missing */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Design not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    GeoController_listStates: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /**
                         * @description State code used in addresses
                         * @example LA
                         */
                        code: string;
                        /**
                         * @description True when an active shipping zone with an active rate delivers to this state, or to one of its LGAs (TTW-301). Zones that depend on the city or the postal code are not counted: the quote stays the authority.
                         * @example true
                         */
                        deliverable: boolean;
                        /** @example Lagos */
                        name: string;
                    }[];
                };
            };
            /** @description Not signed in */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    GeoController_listLgas: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description State code (e.g. LA) */
                code: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /**
                         * @description True when an active shipping zone with an active rate delivers to this LGA, or to its whole state (TTW-301).
                         * @example true
                         */
                        deliverable: boolean;
                        /** @description LGA id to send as `lgaId` on an address */
                        id: string;
                        /** @example Ikeja */
                        name: string;
                    }[];
                };
            };
            /** @description Not signed in */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unknown state code (GEO_STATE_NOT_FOUND) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AppController_getHealth: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AppController_getLive: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AppController_getReady: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    InventoryController_getByVariantId: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Product variant ID */
                variantId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Variant inventory (stock, reserved, lowStockThreshold) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        inventory?: {
                            lowStockThreshold?: number;
                            reserved?: number;
                            stockOnHand?: number;
                            trackInventory?: boolean;
                        };
                        isAvailable?: boolean;
                        product?: {
                            id?: string;
                            name?: string;
                            slug?: string;
                        };
                        sku?: string;
                        variantId?: string;
                        variantName?: string;
                    };
                };
            };
            /** @description Variant not found, or its product is not published */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    ModerationAppealsController_list: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Appeals for the current user */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    ModerationAppealsController_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Moderation decision id to appeal */
                    decisionId: string;
                    /** @description Owner statement (no binary evidence in slice 1) */
                    statement: string;
                };
            };
        };
        responses: {
            /** @description Appeal created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not eligible / window expired */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Active appeal already exists */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    ModerationAppealsController_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Appeal ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Appeal detail */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    ModerationAppealsController_withdraw: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Appeal ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Appeal withdrawn */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    NotificationUnsubscribeController_unsubscribe: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Signed unsubscribe token from email footer (HMAC, scoped, expiring). */
                    token: string;
                };
            };
        };
        responses: {
            /** @description Unsubscribe applied */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid or expired token */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    OrdersController_findAll: {
        parameters: {
            query?: {
                page?: number;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of my orders */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            /** Format: date-time */
                            createdAt: string;
                            currency: string;
                            /** Format: date-time */
                            expiresAt?: string | null;
                            id: string;
                            /** @description Items with name and variant snapshots, unit price and photo */
                            items: {
                                [key: string]: unknown;
                            }[];
                            paymentStatus: string;
                            status: string;
                            totalAmount: number;
                        }[];
                        limit: number;
                        page: number;
                        total: number;
                        totalPages: number;
                    };
                };
            };
            /** @description Invalid page or limit */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    OrdersController_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example Please pack the two hoodies separately */
                    customerNote?: string | null;
                    /**
                     * @description Discount code (TTW-096), priced again when the order is created. See the quote request.
                     * @example SAVE10
                     */
                    discountCode?: string;
                    idempotencyKey?: string;
                    items: {
                        /** @example campaign-1 */
                        campaignId?: string;
                        /** @example design-1 */
                        designId?: string;
                        /** @example 2 */
                        quantity: number;
                        /** @example var-1 */
                        variantId: string;
                    }[];
                    /**
                     * @description Delivery option the customer chose, among the `shippingOptions` of a quote. Left out: STANDARD when the zone offers it, else its cheapest option. Refused with 409 SHIPPING_SERVICE_LEVEL_NOT_OFFERED when the zone does not offer it.
                     * @example EXPRESS
                     */
                    serviceLevel?: string;
                    /** @example addr-1 */
                    shippingAddressId: string;
                };
            };
        };
        responses: {
            /** @description Order created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input or insufficient stock. SHIPPING_ADDRESS_NOT_COVERED — the delivery address matches no shipping zone, or its zone has no active rate (TTW-086); nothing is created, correct the address and retry. ADDRESS_STATE_NOT_DELIVERABLE — the saved address is in a state or LGA we no longer deliver to (TTW-217); orders already created are not affected. ADDRESS_LGA_REQUIRED — the saved address is in a Nigerian state that has LGAs but names none (TTW-221); the customer chooses an LGA and retries. DESIGN_REJECTED — a design on one of the lines was rejected by moderation (TTW-058), or was rejected and no person has approved it since, its copies included (TTW-286); nothing is created, the customer removes that line. Other designs that are pending, flagged or approved can be ordered. PRODUCT_NOT_AVAILABLE — a line is for a product that is not active, draft or archived (TTW-275); nothing is created, the customer removes that line. VARIANT_NOT_FOUND / VARIANT_NOT_AVAILABLE — a line names a variant that no longer exists or is switched off (TTW-299); the body carries its `variantId`, nothing is created, the customer removes that line. VARIANT_NOT_PRICED — a line has no price yet (TTW-361); same body and same remedy. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden — EMAIL_NOT_VERIFIED when the account must verify before ordering */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description IDEMPOTENCY_KEY_REUSED — the idempotency key already belongs to a campaign order. IDEMPOTENCY_KEY_PAYLOAD_MISMATCH — the key was already used with different content (lines, saved delivery address, order note, delivery option); use a new key. A key already used for the same standard request returns that order (201), including under concurrent requests. SHIPPING_SERVICE_LEVEL_NOT_OFFERED — the `serviceLevel` the customer chose is not offered for this address (no active rate of that service level in the zone, or an admin switched it off, TTW-153); nothing is created, review the quote again and choose among its `shippingOptions`. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Pricing unavailable: site settings are not configured (TTW-084) */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    OrdersController_quote: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Discount code (TTW-096). A discount that has a code applies only when its code is sent. Case and surrounding spaces are ignored. Refused with `DISCOUNT_CODE_INVALID`, `DISCOUNT_MINIMUM_NOT_MET` or `DISCOUNT_EXHAUSTED` when it cannot apply.
                     * @example SAVE10
                     */
                    discountCode?: string;
                    items: {
                        /** @example campaign-1 */
                        campaignId?: string;
                        /** @example design-1 */
                        designId?: string;
                        /** @example 2 */
                        quantity: number;
                        /** @example var-1 */
                        variantId: string;
                    }[];
                    /**
                     * @description Delivery option the customer chose, among the `shippingOptions` of a quote. Left out: STANDARD when the zone offers it, else its cheapest option. Refused with 409 SHIPPING_SERVICE_LEVEL_NOT_OFFERED when the zone does not offer it.
                     * @example EXPRESS
                     */
                    serviceLevel?: string;
                    /**
                     * @description Address ID for shipping zone lookup
                     * @example addr-1
                     */
                    shippingAddressId: string;
                };
            };
        };
        responses: {
            /** @description Quote with line items, shipping, VAT, and total. `shippingOptions` lists every delivery option of the zone (one per service level: fee, delivery days, which one is selected); `shippingFee` and the totals are those of the selected option. Send `serviceLevel` to choose one (TTW-153). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /**
                         * @description Every discount applied (TTW-096), in cascade order (variant, product, order), with the amount each took off. Empty when none applied.
                         * @example [
                         *       {
                         *         "amountApplied": 500,
                         *         "discountId": "clx0discount"
                         *       }
                         *     ]
                         */
                        appliedDiscounts: {
                            amountApplied: number;
                            discountId: string;
                        }[];
                        /** @example NGN */
                        currency: string;
                        /** @example 0 */
                        discountAmount: number;
                        /** @description One entry per quoted line, with the server unit price and the line total. */
                        items: {
                            [key: string]: unknown;
                        }[];
                        /** @description How the selected delivery option was priced (rate, bracket, destination); frozen on the order. */
                        shippingBreakdown: {
                            [key: string]: unknown;
                        } | null;
                        /**
                         * @description Delivery fee of the selected delivery option.
                         * @example 1500
                         */
                        shippingFee: number;
                        /** @description Every delivery option of the zone, one per service level (TTW-153). */
                        shippingOptions: {
                            /** @example NGN */
                            currency: string;
                            /**
                             * @description Delivery fee of this option, in the quote currency.
                             * @example 4000
                             */
                            fee: number;
                            /** @description True for the option the totals of this quote are computed with. */
                            isSelected: boolean;
                            /** @example 2 */
                            maxDeliveryDays: number | null;
                            /** @example 1 */
                            minDeliveryDays: number | null;
                            /**
                             * @description Service level name, in capitals. Send it as `serviceLevel` to choose this option.
                             * @example EXPRESS
                             */
                            serviceLevel: string;
                        }[];
                        /** @example 5000 */
                        subtotalAmount: number;
                        /** @example 6500 */
                        totalAmount: number;
                        /** @example 0 */
                        vatAmount: number;
                    };
                };
            };
            /** @description Invalid input or address. SHIPPING_ADDRESS_NOT_COVERED — the delivery address matches no shipping zone, or its zone has no active rate (TTW-086); nothing is created, correct the address and retry. ADDRESS_STATE_NOT_DELIVERABLE — the saved address is in a state or LGA we no longer deliver to (TTW-217); orders already created are not affected. ADDRESS_LGA_REQUIRED — the saved address is in a Nigerian state that has LGAs but names none (TTW-221); the customer chooses an LGA and retries. A line with a `designId` is refused when the design does not exist, is for another product than the variant, or was rejected by moderation — DESIGN_REJECTED (TTW-239), which also covers a design that was rejected and that no person has approved since, its copies included (TTW-286); other PENDING, FLAGGED and APPROVED designs are quoted. PRODUCT_NOT_AVAILABLE — a line is for a product that is not active, draft or archived (TTW-275); nothing is created, the customer removes that line. VARIANT_NOT_FOUND / VARIANT_NOT_AVAILABLE — a line names a variant that no longer exists or is switched off (TTW-299); the body carries its `variantId`, nothing is created, the customer removes that line. VARIANT_NOT_PRICED — a line has no price yet (TTW-361); same body and same remedy. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The address, or a design named on a line, belongs to another customer (TTW-239) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description SHIPPING_SERVICE_LEVEL_NOT_OFFERED — the `serviceLevel` the customer chose is not offered for this address (no active rate of that service level in the zone, or an admin switched it off, TTW-153); nothing is created, review the quote again and choose among its `shippingOptions`. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Pricing unavailable: site settings are not configured (TTW-084) */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    OrdersController_summary: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        deliveredCount: number;
                        latestPlaced?: {
                            /** Format: date-time */
                            createdAt: string;
                            currency: string;
                            /** Format: date-time */
                            expiresAt?: string | null;
                            id: string;
                            /** @description Items with name and variant snapshots, unit price and photo */
                            items: {
                                [key: string]: unknown;
                            }[];
                            paymentStatus: string;
                            status: string;
                            totalAmount: number;
                        } | null;
                        pendingCount: number;
                        /** @description Paid, in progress, shipped or delivered orders */
                        placedCount: number;
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    OrdersController_findOne: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Order ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Customer-safe order detail */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        campaign?: {
                            /** @example camp-1 */
                            id: string;
                            /** @example school-fundraiser */
                            slug: string;
                            /** @example School Fundraiser */
                            title: string;
                        } | null;
                        /** @description Campaign id when this is a fundraiser order */
                        campaignId?: Record<string, never> | null;
                        cancelledAt?: Record<string, never> | null;
                        createdAt: string;
                        /** @enum {string} */
                        currency: "NGN";
                        /** @description Optional note the customer typed at checkout (TTW-197). Plain text: show it as text, never as HTML. */
                        customerNote?: string | null;
                        /** @example 0 */
                        discountAmount: number;
                        expiresAt?: Record<string, never> | null;
                        /** @example order-1 */
                        id: string;
                        items: {
                            /** @example camp-1 */
                            campaignId?: Record<string, never> | null;
                            /** @example design-1 */
                            designId?: Record<string, never> | null;
                            /** @example oi-1 */
                            id: string;
                            /**
                             * @description Photo of the ordered product in the ordered colour (TTW-306): the ordered variant, else another size of the same colour, else a photo shared by all variants. Read live from the catalogue, not frozen. Null when the product has no photo.
                             * @example https://cdn.example.com/products/tee-black.webp
                             */
                            imageUrl?: Record<string, never> | null;
                            /** @description True when snapshotSource is BACKFILLED_CURRENT_CATALOG — display may not match what the buyer originally saw. */
                            legacySnapshotDisclosure?: boolean;
                            /** @example 10000 */
                            lineTotal: number;
                            optionPresentationSnapshot?: {
                                /** @example Size */
                                option: string;
                                /** @example size */
                                optionCode: string;
                                /** @example Large */
                                value: string;
                                /** @example L */
                                valueCode: string;
                            }[] | null;
                            /** @example prod-1 */
                            productId: string;
                            /** @example Classic Tee */
                            productNameSnapshot: string;
                            /** @example 2 */
                            quantity: number;
                            /** @enum {string} */
                            snapshotSource: "BACKFILLED_CURRENT_CATALOG" | "PURCHASE";
                            /** @example 1 */
                            snapshotVersion: number;
                            /**
                             * @description Unit price charged (major units)
                             * @example 5000
                             */
                            unitFinalPrice: number;
                            /** @example Small / Red (SKU-1) */
                            variantDisplaySnapshot: string;
                            /** @example var-1 */
                            variantId: string;
                        }[];
                        /** @description Order-level Paystack reference when set */
                        paymentReference?: Record<string, never> | null;
                        /** @description True when the server allows starting or continuing payment for this owned order */
                        paymentRetryEligible: boolean;
                        /** @enum {string} */
                        paymentStatus: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
                        payments: {
                            /** @example 12500 */
                            amount: number;
                            createdAt: string;
                            /** @enum {string} */
                            currency: "NGN";
                            expiresAt?: Record<string, never> | null;
                            /** @example pay-1 */
                            id: string;
                            /** @description Public-facing provider reference when present */
                            providerRef?: Record<string, never> | null;
                            /** @enum {string} */
                            status: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
                        }[];
                        /**
                         * @description Interim policy / response contract version
                         * @example customer-order-detail/v1-interim-2026-08-21
                         */
                        policyVersion: string;
                        /**
                         * @description Sum of SUCCEEDED refund amounts (major units)
                         * @example 0
                         */
                        refundedAmountConfirmed: number;
                        refunds: {
                            /** @example 2500 */
                            amount: number;
                            createdAt: string;
                            /** @enum {string} */
                            currency: "NGN";
                            /** @example ref-1 */
                            id: string;
                            reason?: Record<string, never> | null;
                            /** @enum {string} */
                            status: "FAILED" | "INITIATED" | "NEEDS_ATTENTION" | "PROCESSING" | "SUCCEEDED";
                        }[];
                        /** @description Server-authoritative cancel/refund/return eligibility (TTW-041). Clients must not invent eligibility. */
                        resolution: Record<string, never>;
                        /** @description Customer-safe shipment summary + timeline when an active outbound shipment exists (TTW-040) */
                        shipment?: {
                            /** @example Manual dispatch */
                            carrierName: string;
                            estimatedDeliveryAt?: Record<string, never> | null;
                            events: {
                                customerMessage?: Record<string, never> | null;
                                exceptionCode?: Record<string, never> | null;
                                /** @example evt-1 */
                                id: string;
                                occurredAt: string;
                                /** @enum {string} */
                                type: "CANCELLED" | "CORRECTION" | "DELIVERED" | "DISPATCHED" | "EXCEPTION" | "IN_TRANSIT" | "OUT_FOR_DELIVERY" | "READY";
                            }[];
                            exceptionCode?: Record<string, never> | null;
                            exceptionMessage?: Record<string, never> | null;
                            /** @example ship-1 */
                            id: string;
                            /** @example shipment-lifecycle/v1-interim-2026-08-21 */
                            policyVersion: string;
                            /** @enum {string} */
                            status: "CANCELLED" | "DELIVERED" | "DISPATCHED" | "EXCEPTION" | "IN_TRANSIT" | "OUT_FOR_DELIVERY" | "READY";
                            /** @description Present only after dispatch */
                            trackingNumber?: Record<string, never> | null;
                            trackingUrl?: Record<string, never> | null;
                        } | null;
                        /**
                         * @description Honest absent-state copy when no shipment exists; null when shipment is present
                         * @example Shipping updates will appear here when available.
                         */
                        shipmentPlaceholder?: Record<string, never> | null;
                        shipping: {
                            city: string;
                            /** @example Nigeria */
                            country: string;
                            /** @description Delivery instructions saved on the order when it was placed (plain text). Not changed by later address edits. */
                            instructions?: string | null;
                            landmark?: Record<string, never> | null;
                            line1: string;
                            line2?: Record<string, never> | null;
                            phone?: Record<string, never> | null;
                            postalCode?: Record<string, never> | null;
                            recipientName?: Record<string, never> | null;
                            state: string;
                        };
                        /** @example 2500 */
                        shippingFee: number;
                        /** @enum {string} */
                        status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                        /** @example 10000 */
                        subtotalAmount: number;
                        /** @example 12500 */
                        totalAmount: number;
                        updatedAt: string;
                        /** @example 750 */
                        vatAmount?: Record<string, never> | null;
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Order not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    OrdersController_cancel: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Order ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The cancelled order (customer-safe projection) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        campaign?: {
                            /** @example camp-1 */
                            id: string;
                            /** @example school-fundraiser */
                            slug: string;
                            /** @example School Fundraiser */
                            title: string;
                        } | null;
                        /** @description Campaign id when this is a fundraiser order */
                        campaignId?: Record<string, never> | null;
                        cancelledAt?: Record<string, never> | null;
                        createdAt: string;
                        /** @enum {string} */
                        currency: "NGN";
                        /** @description Optional note the customer typed at checkout (TTW-197). Plain text: show it as text, never as HTML. */
                        customerNote?: string | null;
                        /** @example 0 */
                        discountAmount: number;
                        expiresAt?: Record<string, never> | null;
                        /** @example order-1 */
                        id: string;
                        items: {
                            /** @example camp-1 */
                            campaignId?: Record<string, never> | null;
                            /** @example design-1 */
                            designId?: Record<string, never> | null;
                            /** @example oi-1 */
                            id: string;
                            /**
                             * @description Photo of the ordered product in the ordered colour (TTW-306): the ordered variant, else another size of the same colour, else a photo shared by all variants. Read live from the catalogue, not frozen. Null when the product has no photo.
                             * @example https://cdn.example.com/products/tee-black.webp
                             */
                            imageUrl?: Record<string, never> | null;
                            /** @description True when snapshotSource is BACKFILLED_CURRENT_CATALOG — display may not match what the buyer originally saw. */
                            legacySnapshotDisclosure?: boolean;
                            /** @example 10000 */
                            lineTotal: number;
                            optionPresentationSnapshot?: {
                                /** @example Size */
                                option: string;
                                /** @example size */
                                optionCode: string;
                                /** @example Large */
                                value: string;
                                /** @example L */
                                valueCode: string;
                            }[] | null;
                            /** @example prod-1 */
                            productId: string;
                            /** @example Classic Tee */
                            productNameSnapshot: string;
                            /** @example 2 */
                            quantity: number;
                            /** @enum {string} */
                            snapshotSource: "BACKFILLED_CURRENT_CATALOG" | "PURCHASE";
                            /** @example 1 */
                            snapshotVersion: number;
                            /**
                             * @description Unit price charged (major units)
                             * @example 5000
                             */
                            unitFinalPrice: number;
                            /** @example Small / Red (SKU-1) */
                            variantDisplaySnapshot: string;
                            /** @example var-1 */
                            variantId: string;
                        }[];
                        /** @description Order-level Paystack reference when set */
                        paymentReference?: Record<string, never> | null;
                        /** @description True when the server allows starting or continuing payment for this owned order */
                        paymentRetryEligible: boolean;
                        /** @enum {string} */
                        paymentStatus: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
                        payments: {
                            /** @example 12500 */
                            amount: number;
                            createdAt: string;
                            /** @enum {string} */
                            currency: "NGN";
                            expiresAt?: Record<string, never> | null;
                            /** @example pay-1 */
                            id: string;
                            /** @description Public-facing provider reference when present */
                            providerRef?: Record<string, never> | null;
                            /** @enum {string} */
                            status: "FAILED" | "INITIATED" | "PENDING" | "SUCCEEDED";
                        }[];
                        /**
                         * @description Interim policy / response contract version
                         * @example customer-order-detail/v1-interim-2026-08-21
                         */
                        policyVersion: string;
                        /**
                         * @description Sum of SUCCEEDED refund amounts (major units)
                         * @example 0
                         */
                        refundedAmountConfirmed: number;
                        refunds: {
                            /** @example 2500 */
                            amount: number;
                            createdAt: string;
                            /** @enum {string} */
                            currency: "NGN";
                            /** @example ref-1 */
                            id: string;
                            reason?: Record<string, never> | null;
                            /** @enum {string} */
                            status: "FAILED" | "INITIATED" | "NEEDS_ATTENTION" | "PROCESSING" | "SUCCEEDED";
                        }[];
                        /** @description Server-authoritative cancel/refund/return eligibility (TTW-041). Clients must not invent eligibility. */
                        resolution: Record<string, never>;
                        /** @description Customer-safe shipment summary + timeline when an active outbound shipment exists (TTW-040) */
                        shipment?: {
                            /** @example Manual dispatch */
                            carrierName: string;
                            estimatedDeliveryAt?: Record<string, never> | null;
                            events: {
                                customerMessage?: Record<string, never> | null;
                                exceptionCode?: Record<string, never> | null;
                                /** @example evt-1 */
                                id: string;
                                occurredAt: string;
                                /** @enum {string} */
                                type: "CANCELLED" | "CORRECTION" | "DELIVERED" | "DISPATCHED" | "EXCEPTION" | "IN_TRANSIT" | "OUT_FOR_DELIVERY" | "READY";
                            }[];
                            exceptionCode?: Record<string, never> | null;
                            exceptionMessage?: Record<string, never> | null;
                            /** @example ship-1 */
                            id: string;
                            /** @example shipment-lifecycle/v1-interim-2026-08-21 */
                            policyVersion: string;
                            /** @enum {string} */
                            status: "CANCELLED" | "DELIVERED" | "DISPATCHED" | "EXCEPTION" | "IN_TRANSIT" | "OUT_FOR_DELIVERY" | "READY";
                            /** @description Present only after dispatch */
                            trackingNumber?: Record<string, never> | null;
                            trackingUrl?: Record<string, never> | null;
                        } | null;
                        /**
                         * @description Honest absent-state copy when no shipment exists; null when shipment is present
                         * @example Shipping updates will appear here when available.
                         */
                        shipmentPlaceholder?: Record<string, never> | null;
                        shipping: {
                            city: string;
                            /** @example Nigeria */
                            country: string;
                            /** @description Delivery instructions saved on the order when it was placed (plain text). Not changed by later address edits. */
                            instructions?: string | null;
                            landmark?: Record<string, never> | null;
                            line1: string;
                            line2?: Record<string, never> | null;
                            phone?: Record<string, never> | null;
                            postalCode?: Record<string, never> | null;
                            recipientName?: Record<string, never> | null;
                            state: string;
                        };
                        /** @example 2500 */
                        shippingFee: number;
                        /** @enum {string} */
                        status: "CANCELLED" | "DELIVERED" | "DRAFT" | "FULFILLED" | "PAID" | "PARTIALLY_REFUNDED" | "PENDING_PAYMENT" | "PROCESSING" | "REFUNDED";
                        /** @example 10000 */
                        subtotalAmount: number;
                        /** @example 12500 */
                        totalAmount: number;
                        updatedAt: string;
                        /** @example 750 */
                        vatAmount?: Record<string, never> | null;
                    };
                };
            };
            /** @description The order cannot be cancelled. `code` is the TTW-041 refusal, e.g. CANCEL_NOT_ALLOWED_USE_REFUND for a paid order or CANCEL_NOT_ALLOWED_TERMINAL for one already cancelled. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Order not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The order was paid or cancelled while the request ran; nothing was changed */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    OrdersController_initiatePayment: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Order ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Customer email for Paystack (defaults to user email if omitted)
                     * @example customer@example.com
                     */
                    customerEmail?: string;
                };
            };
        };
        responses: {
            /** @description Authorization URL and reference. Retries of an active attempt return the same session. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /**
                         * @description Paystack access_code for the same checkout session
                         * @example access_xxx
                         */
                        accessCode: string;
                        /**
                         * @description created = new provider session after reserve; reused = returned an existing INITIATED session; reconciled = recovered a lost PENDING response via same-ref initialize
                         * @enum {string}
                         */
                        attemptOutcome: "created" | "reconciled" | "reused";
                        /**
                         * @description Paystack authorization URL for redirect checkout
                         * @example https://checkout.paystack.com/xxx
                         */
                        authorizationUrl: string;
                        /**
                         * @description Stable payment attempt / Paystack transaction reference
                         * @example ord-clxyz-ab12cd
                         */
                        reference: string;
                    };
                };
            };
            /** @description Invalid order or payment config. code ORDER_NOT_PENDING_PAYMENT when the order is no longer awaiting payment; code PAYMENT_WINDOW_EXPIRED when its payment window has passed (server clock). */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Order not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Active attempt is reserved but not yet ready; retry to attach to the same attempt */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    OrderInvoiceController_download: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Order ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The invoice as a PDF file */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/pdf": string;
                };
            };
            /** @description Order not eligible for an invoice */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Order not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Seller details not set up */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    OrganizerApplicationsController_submit: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    intendedUse: string;
                    organisationName: string;
                    /** @description ISO timestamp when the applicant accepted terms */
                    termsAcceptedAt: string;
                    /** @example organiser-terms/v1-interim-2026-08-21 */
                    termsVersion: string;
                };
            };
        };
        responses: {
            /** @description Application created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not eligible / terms mismatch */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Pending application already exists */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    OrganizerApplicationsController_getEligibility: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Eligibility and latest application */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    OrganizerApplicationsController_getStatus: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Latest application status */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    OrganizerApplicationsController_withdraw: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Application id */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Application withdrawn */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Pending application not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    PayoutProfilesController_findAll: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description List of payout profiles */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    PayoutProfilesController_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example Account Name */
                    accountName: string;
                    /** @example 0123456789 */
                    accountNumber: string;
                    /**
                     * @description Nigerian bank code. Slice 1 stub resolution may auto-verify; live mode leaves PENDING_VERIFICATION (TTW-042).
                     * @example 058
                     */
                    bankCode: string;
                    /** @example GTBank */
                    bankName?: string;
                    /** @example Personal */
                    label: string;
                };
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden — EMAIL_NOT_VERIFIED when the account must verify before managing payout details */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    PayoutProfilesController_findOne: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    PayoutProfilesController_remove: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden — EMAIL_NOT_VERIFIED when the account must verify before managing payout details */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    PayoutProfilesController_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    accountName?: string;
                    accountNumber?: string;
                    /** @description Changing bank identity clears recipient codes, bumps destinationVersion, and requires re-verification (TTW-042). Existing payout snapshots are unaffected. */
                    bankCode?: string;
                    bankName?: string;
                    isDefault?: boolean;
                    label?: string;
                };
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden — EMAIL_NOT_VERIFIED when the account must verify before managing payout details */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    PrivacyController_requestErasure: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    password: string;
                };
            };
        };
        responses: {
            /** @description Erasure request result */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description PRIVACY_OPEN_OBLIGATIONS when commerce obligations remain */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    PrivacyController_requestExport: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    password: string;
                };
            };
        };
        responses: {
            /** @description Export request completed; download within TTL */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Re-authentication failed */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    PrivacyController_list: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Privacy requests for the current user */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    PrivacyController_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Privacy request detail */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    PrivacyController_cancel: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    PrivacyController_downloadExport: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    password: string;
                };
            };
        };
        responses: {
            /** @description Export JSON payload */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Export expired */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    ProductsController_findAll: {
        parameters: {
            query?: {
                page?: number;
                limit?: number;
                /** @description Filter by category ID */
                categoryId?: string;
                /** @description Filter by category slug (ignored if categoryId is set) */
                categorySlug?: string;
                /** @description Only products that have at least one available variant */
                available?: boolean;
                /** @description Full-text search in product name and description (PostgreSQL FTS; multi-word matches any word) */
                search?: string;
                /** @description Products whose name contains this text, ignoring case ("Class" finds "Classic Tee"). Unlike search, a part of a word matches. */
                nameContains?: string;
                /** @description Sort order for the list */
                sort?: "name_asc" | "name_desc" | "newest" | "oldest";
                /** @description Minimum product base price (NGN) */
                minPrice?: number;
                /** @description Maximum product base price (NGN) */
                maxPrice?: number;
                /** @description Only products that have a compare-at price (on sale) */
                onSale?: boolean;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description List of products with category, prices (NGN), thumbnail, and a card summary (colours, size range, bulk tier). No raw variants. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items?: {
                            /** @description Product-level bulk tier with the lowest unit price (NGN); null without tiers. Display only: the cart quote is the price authority. */
                            bulkTier?: {
                                minQuantity?: number;
                                pricePerUnit?: number;
                            } | null;
                            category?: {
                                id?: string;
                                name?: string;
                                slug?: string;
                            };
                            /** @description Colours of the available variants, each once. `hex` is null when none is recorded. */
                            colors?: {
                                code?: string;
                                hex?: string | null;
                                name?: string;
                            }[];
                            description?: string | null;
                            /** @description Shows the "2-Day Express Production Available" tag on the product card. Display only: it changes no price or delivery time. */
                            expressProduction?: boolean;
                            id?: string;
                            /** @description Shows the "Best Seller" badge on the product card. Set by an admin, not computed from sales. */
                            isBestSeller?: boolean;
                            name?: string;
                            prices?: {
                                amount?: number;
                                compareAt?: number | null;
                                currency?: string;
                            }[];
                            /** @description At most one thumbnail */
                            productImageRoles?: {
                                image?: {
                                    altText?: string | null;
                                    id?: string;
                                    url?: string;
                                };
                            }[];
                            /** @description First and last size, for example "S-5XL"; null without sizes */
                            sizeRange?: string | null;
                            slug?: string;
                            status?: string;
                        }[];
                        limit?: number;
                        page?: number;
                        total?: number;
                        totalPages?: number;
                    };
                };
            };
            /** @description Invalid page or limit */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    ProductsController_findOne: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Product ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Product with variants, prices, bulk pricing tiers and like count. The body is the same for every reader; whether the signed-in user likes it is on GET /products/{id}/like. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Product-level bulk tiers (NGN), lowest quantity first; empty without tiers. Display only: the cart quote is the price authority. */
                        bulkPricingTiers?: {
                            currency: string;
                            /** @description Null when the tier has no upper limit */
                            maxQuantity: number | null;
                            minQuantity: number;
                            pricePerUnit: number;
                        }[];
                        category?: Record<string, never>;
                        description?: string | null;
                        /** @description Shows the "2-Day Express Production Available" tag on the product card. Display only: it changes no price or delivery time. */
                        expressProduction?: boolean;
                        id?: string;
                        /** @description Shows the "Best Seller" badge on the product card. Set by an admin, not computed from sales. */
                        isBestSeller?: boolean;
                        /** @description Number of users who like the product */
                        likeCount?: number;
                        name?: string;
                        prices?: unknown[];
                        slug?: string;
                        status?: string;
                        variants?: {
                            availableQuantity?: number | null;
                            /** @description Own bulk tiers of this variant (NGN). When not empty they replace the product tiers. */
                            bulkPricingTiers?: {
                                currency: string;
                                /** @description Null when the tier has no upper limit */
                                maxQuantity: number | null;
                                minQuantity: number;
                                pricePerUnit: number;
                            }[];
                            id?: string;
                            inStock?: boolean;
                            isAvailable?: boolean;
                            name?: string;
                            optionValues?: unknown[];
                            prices?: unknown[];
                            resolvedCompareAt?: number | null;
                            resolvedCurrency?: string;
                            resolvedPrice?: number | null;
                            sku?: string;
                        }[];
                    };
                };
            };
            /** @description Product not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    ProductLikesController_getState: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Product ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Number of users who like the product */
                        likeCount: number;
                        /** @description Whether the signed-in user likes the product */
                        likedByMe: boolean;
                        /** @description Product ID */
                        productId: string;
                    };
                };
            };
            /** @description No valid session */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unknown product, or a product that is not active */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    ProductLikesController_like: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Product ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Number of users who like the product */
                        likeCount: number;
                        /** @description Whether the signed-in user likes the product */
                        likedByMe: boolean;
                        /** @description Product ID */
                        productId: string;
                    };
                };
            };
            /** @description No valid session */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Browser session without a valid X-CSRF-Token header or from a disallowed Origin */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unknown product, or a product that is not active */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    ProductLikesController_unlike: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Product ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Number of users who like the product */
                        likeCount: number;
                        /** @description Whether the signed-in user likes the product */
                        likedByMe: boolean;
                        /** @description Product ID */
                        productId: string;
                    };
                };
            };
            /** @description No valid session */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Browser session without a valid X-CSRF-Token header or from a disallowed Origin */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unknown product, or a product that is not active */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    ProductsController_getWorkshop: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Product ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Workshop context: product metadata, options, views with print areas, template layers, and effects */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        product?: {
                            id?: string;
                            name?: string;
                            options?: unknown[];
                            slug?: string;
                        };
                        views?: {
                            displayName?: string;
                            effects?: unknown[];
                            id?: string;
                            isDefault?: boolean;
                            isDesignable?: boolean;
                            key?: string;
                            printArea?: Record<string, never> | null;
                            sortOrder?: number;
                            templateLayers?: unknown[];
                        }[];
                    };
                };
            };
            /** @description Product not found, or not published (draft or archived) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    PublicDesignsController_findByShareToken: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description High-entropy design share bearer token */
                shareToken: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Shared design (read-only allowlist) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Shared design not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    PublicDesignsController_sharedAssetFile: {
        parameters: {
            query?: {
                /** @description Which rendition to read. Defaults to the original. */
                variant?: "display" | "original" | "thumb";
            };
            header?: never;
            path: {
                /** @description High-entropy design share bearer token */
                shareToken: string;
                /** @description Design asset id */
                designAssetId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The image (PNG, JPEG or WebP). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "image/*": string;
                };
            };
            /** @description Unknown variant */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unknown, revoked or expired link, design not approved, image not used by this design or owned by someone else, file not usable, or rendition not ready */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    PublicFundraisersController_listIndexable: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Indexable fundraiser slugs */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            /** @example school-fundraiser */
                            slug: string;
                            /** @example 2026-08-22T12:00:00.000Z */
                            updatedAt: string;
                        }[];
                    };
                };
            };
        };
    };
    PublicFundraisersController_getBySlug: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Campaign slug */
                slug: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Campaign with sellable offers and performance snapshot */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @example NGN */
                        currency: string;
                        /** @example 120000 */
                        currentAmount: number;
                        description?: Record<string, never> | null;
                        /** Format: date-time */
                        endDate?: string | null;
                        goalAmount?: Record<string, never> | null;
                        /** @example camp-1 */
                        id: string;
                        /**
                         * @description Versioned offer/disclosure policy identifier
                         * @example public-campaign-offer/v1-interim-2026-08-21
                         */
                        offerPolicyVersion: string;
                        organizer?: {
                            firstName?: Record<string, never> | null;
                            lastName?: Record<string, never> | null;
                        } | null;
                        /** @description Number of paid orders. Only set once the campaign has ended (archive summary); null while it is live. */
                        paidOrderCount?: number | null;
                        performance: {
                            /** @example NGN */
                            currency: string;
                            /** @example 120000 */
                            currentAmount: number;
                            /** @example 500000 */
                            goalAmount?: Record<string, never> | null;
                        };
                        /** @description Sellable campaign product offers only */
                        products: {
                            /**
                             * @description Campaign base price in integer minor units (before upcharges)
                             * @example 500000
                             */
                            baseAmountMinor: number;
                            /** @example cp-1 */
                            campaignProductId: string;
                            /** @example NGN */
                            currency: string;
                            design: {
                                /** @example design-1 */
                                id: string;
                                /** @example School crest */
                                name: string;
                                thumbnailUrl?: Record<string, never> | null;
                            };
                            options: {
                                /** @example color */
                                code: string;
                                /** @example opt-1 */
                                id: string;
                                /** @example Color */
                                name: string;
                                /** @example 0 */
                                sortOrder: number;
                                values: {
                                    /** @example Black */
                                    displayName: string;
                                    /** @example ov-1 */
                                    id: string;
                                    /** @description Safe display metadata only (e.g. { hex: "#000000" }) */
                                    metadata?: Record<string, never> | null;
                                    /** @example 0 */
                                    sortOrder: number;
                                    /** @example BLACK */
                                    valueCode: string;
                                }[];
                            }[];
                            /**
                             * @description before discounts, shipping and VAT
                             * @example before discounts, shipping and VAT
                             */
                            priceDisclosure: string;
                            product: {
                                description?: Record<string, never> | null;
                                /** @example prod-1 */
                                id: string;
                                /** @example Classic Tee */
                                name: string;
                                /** @example classic-tee */
                                slug: string;
                            };
                            /** @example prod-1 */
                            productId: string;
                            variants: {
                                /** @description Whether the variant is currently selectable. Never includes exact stock counts. */
                                available: boolean;
                                /** @example NGN */
                                currency: string;
                                /** @example var-1 */
                                id: string;
                                /**
                                 * @description Value codes aligned with optionValueIds
                                 * @example [
                                 *       "BLACK",
                                 *       "L"
                                 *     ]
                                 */
                                optionValueCodes: string[];
                                /**
                                 * @description ProductOptionValue ids that define this variant
                                 * @example [
                                 *       "ov-1",
                                 *       "ov-2"
                                 *     ]
                                 */
                                optionValueIds: string[];
                                /**
                                 * @description Display unit price in integer minor units (campaign base + option upcharges)
                                 * @example 550000
                                 */
                                unitAmountMinor: number;
                            }[];
                        }[];
                        /** @example school-fundraiser */
                        slug: string;
                        /** Format: date-time */
                        startDate?: string | null;
                        /** @example ACTIVE */
                        status: string;
                        story?: Record<string, never> | null;
                        /** @example School Fundraiser */
                        title: string;
                    };
                };
            };
            /** @description Campaign not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AddressesController_findAll: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description List of addresses retrieved successfully */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        addressLine1?: string;
                        addressLine2?: string | null;
                        administrativeAreaLevel1?: string | null;
                        administrativeAreaLevel2?: string | null;
                        city?: string;
                        country?: string;
                        countryCode?: string;
                        /** Format: date-time */
                        createdAt?: string;
                        dependentLocality?: string | null;
                        formattedAddress?: string | null;
                        googlePlaceId?: string | null;
                        id?: string;
                        instructions?: string | null;
                        isDefault?: boolean;
                        landmark?: string | null;
                        latitude?: number | null;
                        lgaId?: string | null;
                        locality?: string | null;
                        longitude?: number | null;
                        phone?: string | null;
                        postalCode?: string | null;
                        provider?: string;
                        recipientName?: string | null;
                        state?: string;
                        stateCode?: string | null;
                        /** Format: date-time */
                        updatedAt?: string;
                        userId?: string;
                    }[];
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AddressesController_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example 123 Main Street */
                    addressLine1: string;
                    /** @example Apt 4B */
                    addressLine2?: string;
                    /** @example Lagos */
                    administrativeAreaLevel1?: string;
                    /** @example Ikeja */
                    administrativeAreaLevel2?: string;
                    /** @example Lagos */
                    city: string;
                    /**
                     * @default Nigeria
                     * @example Nigeria
                     */
                    country?: string;
                    /**
                     * @description ISO 3166-1 alpha-2 country code. Full-width and lower-case letters are folded to upper-case ASCII (for example NG); anything that is not a real code is refused with 400.
                     * @default NG
                     * @example NG
                     */
                    countryCode?: string;
                    /** @example Victoria Island */
                    dependentLocality?: string;
                    /** @example 12 Broad Street, Lagos, Nigeria */
                    formattedAddress?: string;
                    /** @example ChIJrTLr-GyuEmsRBfy61i59si0 */
                    googlePlaceId?: string;
                    /**
                     * @description Plain-text delivery instructions (at most 500 characters). Send null to remove saved instructions.
                     * @example Leave at gate
                     */
                    instructions?: string | null;
                    /**
                     * @default false
                     * @example false
                     */
                    isDefault?: boolean;
                    /** @example Near the roundabout */
                    landmark?: string;
                    /** @example 6.5244 */
                    latitude?: number;
                    /**
                     * @description LGA id. Only used for Nigerian addresses: for any other country it is ignored and stored as null.
                     * @example cme4abcd1234
                     */
                    lgaId?: string;
                    /** @example Lagos */
                    locality?: string;
                    /** @example 3.3792 */
                    longitude?: number;
                    /** @example +2348012345678 */
                    phone?: string;
                    /** @example 100001 */
                    postalCode?: string;
                    /**
                     * @default MANUAL
                     * @enum {string}
                     */
                    provider?: "GOOGLE_PLACES" | "MANUAL" | "OTHER";
                    /** @example John Doe */
                    recipientName?: string;
                    /** @example Lagos */
                    state: string;
                    /**
                     * @description Code of the state. It identifies the state and decides the stored name; a state text that names another state is refused (ADDRESS_STATE_MISMATCH). Only used for Nigerian addresses: for any other country it is ignored and stored as null.
                     * @example LA
                     */
                    stateCode?: string;
                };
            };
        };
        responses: {
            /** @description Address created successfully */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        addressLine1?: string;
                        addressLine2?: string | null;
                        administrativeAreaLevel1?: string | null;
                        administrativeAreaLevel2?: string | null;
                        city?: string;
                        country?: string;
                        countryCode?: string;
                        /** Format: date-time */
                        createdAt?: string;
                        dependentLocality?: string | null;
                        formattedAddress?: string | null;
                        googlePlaceId?: string | null;
                        id?: string;
                        instructions?: string | null;
                        isDefault?: boolean;
                        landmark?: string | null;
                        latitude?: number | null;
                        lgaId?: string | null;
                        locality?: string | null;
                        longitude?: number | null;
                        phone?: string | null;
                        postalCode?: string | null;
                        provider?: string;
                        recipientName?: string | null;
                        state?: string;
                        stateCode?: string | null;
                        /** Format: date-time */
                        updatedAt?: string;
                        userId?: string;
                    };
                };
            };
            /** @description Invalid input data; a Nigerian state the platform does not know (code ADDRESS_STATE_UNKNOWN); or a stateCode and a state text that name two different states (code ADDRESS_STATE_MISMATCH); or a Nigerian address in a state that has active LGAs with no LGA (code ADDRESS_LGA_REQUIRED, TTW-221) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AddressesController_findUnique: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Address ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Address retrieved successfully */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        addressLine1?: string;
                        addressLine2?: string | null;
                        administrativeAreaLevel1?: string | null;
                        administrativeAreaLevel2?: string | null;
                        city?: string;
                        country?: string;
                        countryCode?: string;
                        /** Format: date-time */
                        createdAt?: string;
                        dependentLocality?: string | null;
                        formattedAddress?: string | null;
                        googlePlaceId?: string | null;
                        id?: string;
                        instructions?: string | null;
                        isDefault?: boolean;
                        landmark?: string | null;
                        latitude?: number | null;
                        lgaId?: string | null;
                        locality?: string | null;
                        longitude?: number | null;
                        phone?: string | null;
                        postalCode?: string | null;
                        provider?: string;
                        recipientName?: string | null;
                        state?: string;
                        stateCode?: string | null;
                        /** Format: date-time */
                        updatedAt?: string;
                        userId?: string;
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Address not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AddressesController_remove: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Address ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Address deleted successfully */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Address not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The address is used by an order and cannot be deleted (code ADDRESS_IN_USE). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    AddressesController_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Address ID */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example 123 Main Street */
                    addressLine1?: string;
                    /** @example Apt 4B */
                    addressLine2?: string;
                    /** @example Lagos */
                    administrativeAreaLevel1?: string;
                    /** @example Ikeja */
                    administrativeAreaLevel2?: string;
                    /** @example Lagos */
                    city?: string;
                    /** @example Nigeria */
                    country?: string;
                    /**
                     * @description ISO 3166-1 alpha-2 country code. Full-width and lower-case letters are folded to upper-case ASCII (for example NG); anything that is not a real code is refused with 400.
                     * @example NG
                     */
                    countryCode?: string;
                    /** @example Victoria Island */
                    dependentLocality?: string;
                    /** @example 12 Broad Street, Lagos, Nigeria */
                    formattedAddress?: string;
                    /** @example ChIJrTLr-GyuEmsRBfy61i59si0 */
                    googlePlaceId?: string;
                    /**
                     * @description Plain-text delivery instructions (at most 500 characters). Send null to remove saved instructions.
                     * @example Leave at gate
                     */
                    instructions?: string | null;
                    /** @example false */
                    isDefault?: boolean;
                    /** @example Near the roundabout */
                    landmark?: string;
                    /** @example 6.5244 */
                    latitude?: number;
                    /**
                     * @description LGA id. Omit to keep the saved LGA; send null to remove it (the state is not changed). Only used for Nigerian addresses: for any other country it is ignored and stored as null.
                     * @example cme4abcd1234
                     */
                    lgaId?: string | null;
                    /** @example Lagos */
                    locality?: string;
                    /** @example 3.3792 */
                    longitude?: number;
                    /** @example +2348012345678 */
                    phone?: string;
                    /** @example 100001 */
                    postalCode?: string;
                    /** @enum {string} */
                    provider?: "GOOGLE_PLACES" | "MANUAL" | "OTHER";
                    /** @example John Doe */
                    recipientName?: string;
                    /** @example Lagos */
                    state?: string;
                    /**
                     * @description Code of the state. It identifies the state and decides the stored name; a state text that names another state is refused (ADDRESS_STATE_MISMATCH). Only used for Nigerian addresses: for any other country it is ignored and stored as null.
                     * @example LA
                     */
                    stateCode?: string;
                };
            };
        };
        responses: {
            /** @description Address updated successfully */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        addressLine1?: string;
                        addressLine2?: string | null;
                        administrativeAreaLevel1?: string | null;
                        administrativeAreaLevel2?: string | null;
                        city?: string;
                        country?: string;
                        countryCode?: string;
                        /** Format: date-time */
                        createdAt?: string;
                        dependentLocality?: string | null;
                        formattedAddress?: string | null;
                        googlePlaceId?: string | null;
                        id?: string;
                        instructions?: string | null;
                        isDefault?: boolean;
                        landmark?: string | null;
                        latitude?: number | null;
                        lgaId?: string | null;
                        locality?: string | null;
                        longitude?: number | null;
                        phone?: string | null;
                        postalCode?: string | null;
                        provider?: string;
                        recipientName?: string | null;
                        state?: string;
                        stateCode?: string | null;
                        /** Format: date-time */
                        updatedAt?: string;
                        userId?: string;
                    };
                };
            };
            /** @description Invalid input data; a Nigerian state the platform does not know (code ADDRESS_STATE_UNKNOWN); or a stateCode and a state text that name two different states (code ADDRESS_STATE_MISMATCH); or a Nigerian address in a state that has active LGAs with no LGA (code ADDRESS_LGA_REQUIRED, TTW-221) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Address not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    NotificationPreferencesController_getPreferences: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Preference matrix */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    NotificationPreferencesController_updatePreferences: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    preferences: {
                        /** @enum {string} */
                        category: "MARKETING" | "ORGANISER_OPERATIONAL" | "SECURITY" | "TRANSACTIONAL";
                        /** @enum {string} */
                        channel: "EMAIL" | "SMS";
                        enabled: boolean;
                    }[];
                };
            };
        };
        responses: {
            /** @description Updated preferences */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Required category or missing marketing consent */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    NotificationPreferencesController_grantMarketingConsent: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    channel: "EMAIL" | "SMS";
                };
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    UsersController_getProfile: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description User profile retrieved successfully */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: date-time */
                        createdAt?: string;
                        email?: string;
                        firstName?: string | null;
                        id?: string;
                        lastName?: string | null;
                        phone?: string | null;
                        /** @enum {string} */
                        role?: "ADMIN" | "CUSTOMER" | "ORGANIZER";
                        /** @example ACTIVE */
                        status?: string;
                        /** Format: date-time */
                        updatedAt?: string;
                    };
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description User not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    UsersController_updateProfile: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @example John */
                    firstName?: string;
                    /** @example Doe */
                    lastName?: string;
                    /** @example +2348012345678 */
                    phone?: string;
                };
            };
        };
        responses: {
            /** @description Profile updated successfully */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: date-time */
                        createdAt?: string;
                        email?: string;
                        firstName?: string | null;
                        id?: string;
                        lastName?: string | null;
                        phone?: string | null;
                        /** @enum {string} */
                        role?: "ADMIN" | "CUSTOMER" | "ORGANIZER";
                        /** @example ACTIVE */
                        status?: string;
                        /** Format: date-time */
                        updatedAt?: string;
                    };
                };
            };
            /** @description Invalid input data */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description User not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    UsersController_getAvatar: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The picture, as a 256 px WebP image. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "image/webp": string;
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The user has no picture */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    UsersController_uploadAvatar: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": {
                    /** Format: binary */
                    file: string;
                };
            };
        };
        responses: {
            /** @description Picture stored. `avatarVersion` busts caches of the picture. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        avatarVersion: string;
                    };
                };
            };
            /** @description Missing file, file over 5 MB, not a JPEG, PNG or WebP image, or rejected by the scan */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The picture was changed at the same time; try again */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The file scanner is unavailable; nothing was stored */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    UsersController_removeAvatar: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Picture removed (or none) */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
}


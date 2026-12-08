import { isDoNotTrackEnabled, loadConsent } from "./consent";
import type {
  AnalyticsConfig,
  AnalyticsEvent,
  TutorialEventName,
  TutorialEventProperties,
} from "./types";

// Analytics state (singleton)
type AnalyticsState = {
  app: string;
  debug?: boolean;
  traits?: Record<string, unknown>;
  userId?: string;
  version?: number;
};

let analyticsState: AnalyticsState | undefined;

// eslint-disable-next-line write-good-comments/write-good-comments -- published TSDoc in the .d.ts; the flagged word asks for a count, not a hedge
/**
 * Default `maxQueuedEvents`: how many `track` and `trackPage` calls are kept
 * in memory before `initAnalytics` runs.
 */
export const DEFAULT_MAX_QUEUED_EVENTS = 100;

// Queue for events before initialization
let eventQueue: AnalyticsEvent[] = [];
let maxQueuedEvents = DEFAULT_MAX_QUEUED_EVENTS;

// Track initialization state
let isInitialized = false;
let isBlocked = false;

/**
 * Reset analytics state (for testing only)
 * @internal
 */
export function _resetAnalyticsState(): void {
  analyticsState = undefined;
  eventQueue = [];
  maxQueuedEvents = DEFAULT_MAX_QUEUED_EVENTS;
  isInitialized = false;
  isBlocked = false;
}

/**
 * Set the pre-init queue limit and keep only the first `limit` queued events.
 * A value that is not a non-negative safe integer means the default.
 * @internal
 */
export function setMaxQueuedEvents(limit: number | undefined): void {
  maxQueuedEvents =
    typeof limit === "number" && Number.isSafeInteger(limit) && limit >= 0
      ? limit
      : DEFAULT_MAX_QUEUED_EVENTS;
  eventQueue = eventQueue.slice(0, maxQueuedEvents);
}

/**
 * Build a queued event; `properties` is set only when given.
 */
function queuedEvent(
  name: string,
  properties: Record<string, unknown> | undefined,
): AnalyticsEvent {
  return {
    name,
    ...(properties === undefined ? {} : { properties }),
    timestamp: new Date().toISOString(),
  };
}

/**
 * Queue an event before init; calls past the limit are dropped.
 */
function enqueue(event: AnalyticsEvent): void {
  if (eventQueue.length < maxQueuedEvents) eventQueue.push(event);
}

/**
 * Block tracking and drop queued events, so nothing recorded before the
 * decision is flushed later.
 */
function block(): void {
  isBlocked = true;
  eventQueue = [];
}

/**
 * Log event in debug mode
 */
function debugLog(type: string, data?: unknown): void {
  if (analyticsState?.debug) {
    // eslint-disable-next-line no-console -- Debug logging is intentional
    console.log(`[analytics:${type}]`, data);
  }
}

/**
 * Central tracking point. The library has no transport: events are only
 * logged in debug mode and are not sent anywhere.
 */
function sendEvent(name: string, properties?: Record<string, unknown>): void {
  debugLog("track", { name, properties });
}

/**
 * Start the shared analytics instance and flush queued events. Blocks tracking,
 * and drops the queue, when Do Not Track is on or stored consent declines it.
 * @see https://oss.vllnt.com/packages/analytics
 */
export function initAnalytics(config: AnalyticsConfig): void {
  if (analyticsState) return;

  setMaxQueuedEvents(config.maxQueuedEvents);

  // Check Do Not Track
  if (isDoNotTrackEnabled()) {
    block();
    debugLog("init", "Do Not Track enabled, analytics blocked");
    return;
  }

  // Check consent
  const consent = loadConsent();
  if (consent && !consent.analytics) {
    block();
    debugLog("init", "Analytics consent declined");
    return;
  }

  analyticsState = {
    app: config.app,
    ...(config.debug === undefined ? {} : { debug: config.debug }),
    ...(config.version === undefined ? {} : { version: config.version }),
  };

  isInitialized = true;

  debugLog("init", { app: config.app, version: config.version });

  // Process queued events
  processQueue();
}

/**
 * Process queued events after initialization
 */
function processQueue(): void {
  if (!analyticsState || isBlocked) return;

  // Process and clear the queue
  const queue = [...eventQueue];
  eventQueue = [];

  queue.forEach((event) => {
    if (event.name === "__page__") {
      debugLog("page", event.properties);
    } else {
      sendEvent(event.name, event.properties);
    }
  });
}

/**
 * Track a custom event. Events with an empty or non-string name are ignored.
 * Before init, only the first `maxQueuedEvents` calls (shared with
 * `trackPage`) are queued.
 */
export function track(
  name: string,
  properties?: Record<string, unknown>,
): void {
  if (typeof window === "undefined") return;
  if (typeof name !== "string" || name === "") return;

  if (isBlocked) return;

  const event = queuedEvent(name, properties);

  if (!isInitialized) {
    enqueue(event);
    return;
  }

  sendEvent(name, properties);
}

/**
 * Track a page view. Before init, it shares the `maxQueuedEvents` limit with
 * `track`.
 */
export function trackPage(properties?: Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  if (isBlocked) return;

  if (!isInitialized) {
    enqueue(queuedEvent("__page__", properties));
    return;
  }

  debugLog("page", properties);
}

/**
 * Identify a user. An empty or non-string user id is ignored.
 */
export function identify(
  userId: string,
  traits?: Record<string, unknown>,
): void {
  if (typeof window === "undefined") return;
  if (typeof userId !== "string" || userId === "") return;
  if (isBlocked) return;

  if (!isInitialized || !analyticsState) {
    return;
  }

  analyticsState.userId = userId;
  if (traits === undefined) {
    delete analyticsState.traits;
  } else {
    analyticsState.traits = traits;
  }

  debugLog("identify", { traits, userId });
}

/**
 * Reset analytics state (on logout)
 */
export function resetAnalytics(): void {
  if (typeof window === "undefined") return;

  if (analyticsState) {
    delete analyticsState.userId;
    delete analyticsState.traits;
  }

  debugLog("reset");
}

/**
 * Enable analytics after consent is given
 */
export function enableAnalytics(config: AnalyticsConfig): void {
  if (isBlocked && !isDoNotTrackEnabled()) {
    isBlocked = false;
    analyticsState = undefined;
    initAnalytics(config);
  }
}

/**
 * Disable analytics after consent is revoked.
 * NOTE: Does not clear in-memory userId/traits (GDPR Art. 17 limitation).
 * Callers should trigger a page reload or call resetAnalytics() to purge PII.
 */
export function disableAnalytics(): void {
  block();
}

// eslint-disable-next-line write-good-comments/write-good-comments -- published TSDoc in the .d.ts; rewording it changes the declarations
/**
 * Check if analytics is currently enabled
 */
export function isAnalyticsEnabled(): boolean {
  return isInitialized && !isBlocked;
}

/**
 * Get current analytics state (for advanced usage/debugging)
 */
export function getAnalyticsState(): AnalyticsState | undefined {
  return analyticsState;
}

// Tutorial-specific tracking helpers

/**
 * Track tutorial start
 */
export function trackTutorialStart(
  properties: Omit<TutorialEventProperties, "section_id">,
): void {
  track("tutorial_start" satisfies TutorialEventName, properties);
}

/**
 * Track section view
 */
export function trackSectionView(properties: TutorialEventProperties): void {
  track("tutorial_section_view" satisfies TutorialEventName, properties);
}

/**
 * Track section completion
 */
export function trackSectionComplete(
  properties: TutorialEventProperties,
): void {
  track("tutorial_section_complete" satisfies TutorialEventName, properties);
}

/**
 * Track tutorial completion
 */
export function trackTutorialComplete(
  properties: Omit<TutorialEventProperties, "section_id">,
): void {
  track("tutorial_complete" satisfies TutorialEventName, properties);
}

/**
 * Track navigation between sections
 */
export function trackTutorialNavigation(
  properties: TutorialEventProperties & {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key (snake_case event property name)
    navigation_type: "keyboard" | "next" | "prev" | "toc";
  },
): void {
  track("tutorial_navigation" satisfies TutorialEventName, properties);
}

/**
 * Track time spent on a section
 */
export function trackTimeSpent(
  properties: TutorialEventProperties & {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key (snake_case event property name)
    time_spent_seconds: number;
  },
): void {
  track("tutorial_time_spent" satisfies TutorialEventName, properties);
}

/**
 * Analytics consent state stored in localStorage
 */
export type ConsentState = {
  /** Whether analytics tracking is allowed */
  analytics: boolean;
  /** Whether functional cookies are allowed (always true for site operation) */
  functional: boolean;
  /** ISO timestamp when consent was given */
  timestamp: string;
  /** Version of consent prompt (bump to re-prompt users) */
  version: number;
};

/**
 * Consent categories that can be toggled
 */
export type ConsentCategory = "analytics" | "functional";

/**
 * Tutorial-specific event names
 */
export type TutorialEventName =
  | "tutorial_complete"
  | "tutorial_navigation"
  | "tutorial_section_complete"
  | "tutorial_section_view"
  | "tutorial_start"
  | "tutorial_time_spent";

/**
 * Tutorial event properties
 */
export type TutorialEventProperties = {
  /** Completion percentage (0-100) */
  // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key (snake_case event property name)
  completion_percent?: number;
  /** User's locale */
  locale: string;
  /** Navigation method used */
  // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key (snake_case event property name)
  navigation_type?: "keyboard" | "next" | "prev" | "toc";
  /** Section identifier */
  // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key (snake_case event property name)
  section_id?: string;
  /** Section position (0-indexed) */
  // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key (snake_case event property name)
  section_index?: number;
  /** Time spent in seconds */
  // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key (snake_case event property name)
  time_spent_seconds?: number;
  /** Total number of sections */
  // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key (snake_case event property name)
  total_sections?: number;
  /** Unique tutorial identifier (contentId) */
  // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key (snake_case event property name)
  tutorial_id: string;
  /** Human-readable tutorial title */
  // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key (snake_case event property name)
  tutorial_title: string;
};

/**
 * Generic analytics event
 */
export type AnalyticsEvent = {
  name: string;
  properties?: Record<string, unknown>;
  timestamp?: string;
};

/**
 * Analytics instance configuration
 */
export type AnalyticsConfig = {
  /** Application name for analytics */
  app: string;
  /** Enable debug mode */
  debug?: boolean;
  // eslint-disable-next-line write-good-comments/write-good-comments -- published TSDoc in the .d.ts; the flagged word asks for a count, not a hedge
  /**
   * How many `track` and `trackPage` calls are queued before `initAnalytics`
   * runs; later calls are dropped. `0` queues nothing. Defaults to
   * `DEFAULT_MAX_QUEUED_EVENTS` (100); any value that is not a non-negative
   * safe integer means the default. `AnalyticsProvider` applies it on mount;
   * without the provider, the default applies until `initAnalytics` runs.
   */
  maxQueuedEvents?: number;
  /** Application version */
  version?: number;
};

/**
 * Hook options for useConsent
 */
export type UseConsentOptions = {
  /** Current consent version (bump to re-prompt) */
  consentVersion?: number;
};

/**
 * Return type for useConsent hook
 */
export type UseConsentReturn = {
  /** Accept all tracking */
  acceptAll: () => void;
  /** Current consent state (null if not yet determined) */
  consent: ConsentState | null;
  /** Decline analytics tracking (functional always on) */
  declineAnalytics: () => void;
  /** Whether consent has been given (any response) */
  hasResponded: boolean;
  // eslint-disable-next-line write-good-comments/write-good-comments -- published TSDoc in the .d.ts; rewording it changes the declarations
  /** Whether currently loading from storage */
  isLoading: boolean;
  /** Reset consent (will re-show banner) */
  resetConsent: () => void;
  /** Update specific consent category */
  updateConsent: (category: ConsentCategory, value: boolean) => void;
};

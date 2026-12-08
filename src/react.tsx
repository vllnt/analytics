"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  disableAnalytics,
  enableAnalytics,
  initAnalytics,
  setMaxQueuedEvents,
} from "./analytics";
import {
  clearConsent,
  CONSENT_VERSION,
  createAcceptAllConsent,
  createDeclineAnalyticsConsent,
  loadConsent,
  needsRePrompt,
  saveConsent,
  updateConsentCategory,
} from "./consent";
import type {
  AnalyticsConfig,
  ConsentCategory,
  ConsentState,
  UseConsentOptions,
  UseConsentReturn,
} from "./types";

// Context for analytics configuration
type AnalyticsContextValue = {
  acceptAll: () => void;
  config: AnalyticsConfig;
  consent: ConsentState | null;
  declineAnalytics: () => void;
  hasResponded: boolean;
  isLoading: boolean;
  resetConsent: () => void;
  updateConsent: (category: ConsentCategory, value: boolean) => void;
};

const AnalyticsContext = createContext<AnalyticsContextValue | null>(null);

/**
 * Consent state plus a ref that every write updates at once. `updateConsent`
 * reads the ref, so calls in one event handler build on each other instead of
 * on the value from the last render.
 */
function useLatestConsent(initial: () => ConsentState | null) {
  const [state, setState] = useState(initial);
  const latestConsent = useRef(state);
  const setConsent = useCallback((next: ConsentState | null) => {
    latestConsent.current = next;
    setState(next);
  }, []);
  return [state, latestConsent, setConsent] as const;
}

/**
 * The stored consent, or null when none is stored or it needs a new prompt
 * (then the stored consent is cleared).
 */
function loadCurrentConsent(consentVersion: number): ConsentState | null {
  const stored = loadConsent();
  if (!stored) return null;
  if (needsRePrompt(stored, consentVersion)) {
    clearConsent();
    return null;
  }
  return stored;
}

/**
 * Start analytics when consent allows it; block it (and drop queued events)
 * when the stored choice is a decline.
 */
function useAnalyticsGate(
  consent: ConsentState | null,
  config: AnalyticsConfig,
): void {
  useEffect(() => {
    if (!consent) return;
    if (consent.analytics) {
      initAnalytics(config);
    } else {
      disableAnalytics();
    }
  }, [consent, config]);
}

type ConsentSetters = {
  latestConsent: { readonly current: ConsentState | null };
  setConsent: (next: ConsentState | null) => void;
  setHasResponded: (value: boolean) => void;
};

/**
 * The provider's consent actions: each saves the choice, then starts or
 * blocks analytics to match it.
 */
function useProviderActions(
  config: AnalyticsConfig,
  consentVersion: number,
  { latestConsent, setConsent, setHasResponded }: ConsentSetters,
) {
  const acceptAll = useCallback(() => {
    const newConsent = { ...createAcceptAllConsent(), version: consentVersion };
    saveConsent(newConsent);
    setConsent(newConsent);
    setHasResponded(true);
    enableAnalytics(config);
  }, [config, consentVersion, setConsent, setHasResponded]);

  const declineAnalytics = useCallback(() => {
    const newConsent = {
      ...createDeclineAnalyticsConsent(),
      version: consentVersion,
    };
    saveConsent(newConsent);
    setConsent(newConsent);
    setHasResponded(true);
    disableAnalytics();
  }, [consentVersion, setConsent, setHasResponded]);

  const updateConsentHandler = useCallback(
    (category: ConsentCategory, value: boolean) => {
      const current = latestConsent.current;
      if (!current) return;

      const newConsent = updateConsentCategory(current, category, value);
      saveConsent(newConsent);
      setConsent(newConsent);

      // Update analytics state
      if (category === "analytics") {
        if (value) {
          enableAnalytics(config);
        } else {
          disableAnalytics();
        }
      }
    },
    [config, latestConsent, setConsent],
  );

  const resetConsentHandler = useCallback(() => {
    clearConsent();
    setConsent(null);
    setHasResponded(false);
    disableAnalytics();
  }, [setConsent, setHasResponded]);

  return {
    acceptAll,
    declineAnalytics,
    resetConsentHandler,
    updateConsentHandler,
  };
}

/**
 * Analytics provider component
 */
export function AnalyticsProvider({
  children,
  config,
  consentVersion = CONSENT_VERSION,
}: {
  children: ReactNode;
  config: AnalyticsConfig;
  consentVersion?: number;
}) {
  const [consent, latestConsent, setConsent] = useLatestConsent(() => {
    // Runs once, during the first render: the limit is set before any child
    // effect can queue an event and before the consent decision.
    setMaxQueuedEvents(config.maxQueuedEvents);
    return loadCurrentConsent(consentVersion);
  });

  const [hasResponded, setHasResponded] = useState(() => consent !== null);

  useAnalyticsGate(consent, config);

  const {
    acceptAll,
    declineAnalytics,
    resetConsentHandler,
    updateConsentHandler,
  } = useProviderActions(config, consentVersion, {
    latestConsent,
    setConsent,
    setHasResponded,
  });

  const value = useMemo<AnalyticsContextValue>(
    () => ({
      acceptAll,
      config,
      consent,
      declineAnalytics,
      hasResponded,
      isLoading: false,
      resetConsent: resetConsentHandler,
      updateConsent: updateConsentHandler,
    }),
    [
      config,
      consent,
      hasResponded,
      acceptAll,
      declineAnalytics,
      updateConsentHandler,
      resetConsentHandler,
    ],
  );

  return (
    <AnalyticsContext.Provider value={value}>
      {children}
    </AnalyticsContext.Provider>
  );
}

/**
 * Hook to access analytics context
 */
export function useAnalytics() {
  const context = useContext(AnalyticsContext);
  if (!context) {
    throw new Error("useAnalytics must be used within an AnalyticsProvider");
  }
  return context;
}

/**
 * Hook to manage consent state
 */
export function useConsent(options: UseConsentOptions = {}): UseConsentReturn {
  const { consentVersion = CONSENT_VERSION } = options;

  const [consent, latestConsent, setConsent] = useLatestConsent(() =>
    loadCurrentConsent(consentVersion),
  );

  const [hasResponded, setHasResponded] = useState(() => consent !== null);

  const acceptAll = useCallback(() => {
    const newConsent = { ...createAcceptAllConsent(), version: consentVersion };
    saveConsent(newConsent);
    setConsent(newConsent);
    setHasResponded(true);
  }, [consentVersion, setConsent]);

  const declineAnalytics = useCallback(() => {
    const newConsent = {
      ...createDeclineAnalyticsConsent(),
      version: consentVersion,
    };
    saveConsent(newConsent);
    setConsent(newConsent);
    setHasResponded(true);
  }, [consentVersion, setConsent]);

  const updateConsentHandler = useCallback(
    (category: ConsentCategory, value: boolean) => {
      const current = latestConsent.current;
      if (!current) return;

      const newConsent = updateConsentCategory(current, category, value);
      saveConsent(newConsent);
      setConsent(newConsent);
    },
    [latestConsent, setConsent],
  );

  const resetConsentHandler = useCallback(() => {
    clearConsent();
    setConsent(null);
    setHasResponded(false);
  }, [setConsent]);

  return {
    acceptAll,
    consent,
    declineAnalytics,
    hasResponded,
    isLoading: false,
    resetConsent: resetConsentHandler,
    updateConsent: updateConsentHandler,
  };
}

// Re-export core analytics functions for convenience
export { initAnalytics } from "./analytics";

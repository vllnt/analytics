import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from "vitest";

import {
  _resetAnalyticsState,
  DEFAULT_MAX_QUEUED_EVENTS,
  disableAnalytics,
  enableAnalytics,
  getAnalyticsState,
  identify,
  initAnalytics,
  isAnalyticsEnabled,
  resetAnalytics,
  setMaxQueuedEvents,
  track,
  trackPage,
  trackSectionComplete,
  trackSectionView,
  trackTimeSpent,
  trackTutorialComplete,
  trackTutorialNavigation,
  trackTutorialStart,
} from "../analytics";
import { CONSENT_STORAGE_KEY } from "../consent";
import type { ConsentState } from "../types";

import { times } from "./helpers";

type LogSpy = MockInstance<typeof console.log>;

/** Keys of the analytics state, in insertion order. */
const stateKeys = (): string[] => Object.keys(getAnalyticsState() ?? {});

/** Store a consent choice in localStorage. */
const stored = (analytics: boolean): void => {
  const consent: ConsentState = {
    analytics,
    functional: true,
    timestamp: "2025-01-01T00:00:00.000Z",
    version: 1,
  };
  localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(consent));
};

/** Set navigator.doNotTrack to a header value such as "1". */
const setDoNotTrack = (value: string): void => {
  Object.defineProperty(navigator, "doNotTrack", {
    configurable: true,
    value,
    writable: true,
  });
};

/** Unset navigator.doNotTrack. */
const clearDoNotTrack = (): void => {
  Object.defineProperty(navigator, "doNotTrack", {
    configurable: true,
    // eslint-disable-next-line unicorn/no-null -- navigator.doNotTrack is null when unset (DOM contract)
    value: null,
    writable: true,
  });
};

/** Store a consent choice, then make every storage write throw. */
const storeThenFill = (analytics: boolean) => {
  stored(analytics);
  return vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException(
      "The quota has been exceeded.",
      "QuotaExceededError",
    );
  });
};

/** Events logged by the flush, as "track:<name>" or "page:<path>". */
const flushedEvents = (logSpy: LogSpy): string[] =>
  (logSpy.mock.calls as unknown[][]).flatMap(([label, data]) => {
    if (label === "[analytics:track]")
      return [`track:${(data as { name: string }).name}`];
    if (label === "[analytics:page]")
      return [`page:${String((data as { path: unknown }).path)}`];
    return [];
  });

describe("analytics", () => {
  const baseConfig = { app: "test-app", version: 1 };

  beforeEach(() => {
    localStorage.clear();
    _resetAnalyticsState();
    vi.restoreAllMocks();

    // Reset navigator.doNotTrack
    clearDoNotTrack();
  });

  afterEach(() => {
    localStorage.clear();
    _resetAnalyticsState();
  });

  describe("initAnalytics", () => {
    it("creates analytics state with config", () => {
      initAnalytics(baseConfig);

      const state = getAnalyticsState();
      expect(state).toBeDefined();
      expect(state?.app).toBe("test-app");
      expect(state?.version).toBe(1);
    });

    it("does not reinitialize on multiple calls", () => {
      initAnalytics(baseConfig);
      initAnalytics({ app: "different-app", version: 2 });

      const state = getAnalyticsState();
      expect(state?.app).toBe("test-app");
    });

    it("blocks analytics when Do Not Track is enabled", () => {
      setDoNotTrack("1");

      initAnalytics(baseConfig);

      expect(isAnalyticsEnabled()).toBe(false);
    });

    it("blocks analytics when consent is declined", () => {
      const declinedConsent: ConsentState = {
        analytics: false,
        functional: true,
        timestamp: "2025-01-01T00:00:00.000Z",
        version: 1,
      };
      localStorage.setItem(
        CONSENT_STORAGE_KEY,
        JSON.stringify(declinedConsent),
      );

      initAnalytics(baseConfig);

      expect(isAnalyticsEnabled()).toBe(false);
    });

    it("enables analytics when consent is granted", () => {
      const grantedConsent: ConsentState = {
        analytics: true,
        functional: true,
        timestamp: "2025-01-01T00:00:00.000Z",
        version: 1,
      };
      localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(grantedConsent));

      initAnalytics(baseConfig);

      expect(isAnalyticsEnabled()).toBe(true);
    });

    it("enables analytics when no consent is stored (default allow)", () => {
      initAnalytics(baseConfig);

      expect(isAnalyticsEnabled()).toBe(true);
    });

    it("logs init in debug mode", () => {
      const logSpy = vi.spyOn(console, "log").mockReturnValue();

      initAnalytics({ ...baseConfig, debug: true });

      expect(logSpy).toHaveBeenCalledWith("[analytics:init]", {
        app: "test-app",
        version: 1,
      });

      logSpy.mockRestore();
    });
  });

  describe("track", () => {
    it("ignores empty or non-string event names", () => {
      const logSpy = vi.spyOn(console, "log").mockReturnValue();

      initAnalytics({ ...baseConfig, debug: true });
      logSpy.mockClear();
      track("");
      track(undefined as unknown as string);

      expect(logSpy).not.toHaveBeenCalled();
    });

    it("does not queue invalid event names before initialization", () => {
      const logSpy = vi.spyOn(console, "log").mockReturnValue();

      track("");
      initAnalytics({ ...baseConfig, debug: true });

      expect(logSpy).not.toHaveBeenCalledWith(
        "[analytics:track]",
        expect.anything(),
      );
    });

    it("queues events before initialization", () => {
      // Track before init - should be queued without error
      expect(() => {
        track("test_event", { foo: "bar" });
      }).not.toThrow();

      // Initialize
      initAnalytics(baseConfig);

      // Event should have been processed (no error)
      expect(isAnalyticsEnabled()).toBe(true);
    });

    it("does nothing when blocked", () => {
      const declinedConsent: ConsentState = {
        analytics: false,
        functional: true,
        timestamp: "2025-01-01T00:00:00.000Z",
        version: 1,
      };
      localStorage.setItem(
        CONSENT_STORAGE_KEY,
        JSON.stringify(declinedConsent),
      );

      initAnalytics(baseConfig);

      // Should not throw
      expect(() => {
        track("test_event");
      }).not.toThrow();
    });

    it("tracks events after initialization", () => {
      const logSpy = vi.spyOn(console, "log").mockReturnValue();

      initAnalytics({ ...baseConfig, debug: true });

      track("test_event", { value: 123 });

      expect(logSpy).toHaveBeenCalledWith("[analytics:track]", {
        name: "test_event",
        properties: { value: 123 },
      });

      logSpy.mockRestore();
    });

    it("processes queued events on initialization", () => {
      const logSpy = vi.spyOn(console, "log").mockReturnValue();

      // Queue event
      track("queued_event", { queued: true });

      // Initialize with debug
      initAnalytics({ ...baseConfig, debug: true });

      // Queued event should have been processed
      expect(logSpy).toHaveBeenCalledWith("[analytics:track]", {
        name: "queued_event",
        properties: { queued: true },
      });

      logSpy.mockRestore();
    });
  });

  describe("trackPage", () => {
    it("tracks page view after initialization", () => {
      const logSpy = vi.spyOn(console, "log").mockReturnValue();

      initAnalytics({ ...baseConfig, debug: true });
      trackPage({ path: "/test" });

      expect(logSpy).toHaveBeenCalledWith("[analytics:page]", {
        path: "/test",
      });

      logSpy.mockRestore();
    });

    it("queues page views before initialization", () => {
      // Should not throw
      expect(() => {
        trackPage({ path: "/test" });
      }).not.toThrow();
    });

    it("does nothing when blocked", () => {
      const declinedConsent: ConsentState = {
        analytics: false,
        functional: true,
        timestamp: "2025-01-01T00:00:00.000Z",
        version: 1,
      };
      localStorage.setItem(
        CONSENT_STORAGE_KEY,
        JSON.stringify(declinedConsent),
      );

      initAnalytics(baseConfig);

      expect(() => {
        trackPage({ path: "/test" });
      }).not.toThrow();
    });
  });

  describe("identify", () => {
    it("ignores an empty user id", () => {
      initAnalytics(baseConfig);
      identify("user-1");
      identify("");

      expect(getAnalyticsState()?.userId).toBe("user-1");
    });

    it("identifies user after initialization", () => {
      const logSpy = vi.spyOn(console, "log").mockReturnValue();

      initAnalytics({ ...baseConfig, debug: true });
      identify("user-123", { email: "test@example.com" });

      expect(logSpy).toHaveBeenCalledWith("[analytics:identify]", {
        traits: { email: "test@example.com" },
        userId: "user-123",
      });

      const state = getAnalyticsState();
      expect(state?.userId).toBe("user-123");
      expect(state?.traits).toEqual({ email: "test@example.com" });

      logSpy.mockRestore();
    });

    it("does nothing before initialization", () => {
      // Should not throw
      expect(() => {
        identify("user-123");
      }).not.toThrow();
    });

    it("does nothing when blocked", () => {
      const declinedConsent: ConsentState = {
        analytics: false,
        functional: true,
        timestamp: "2025-01-01T00:00:00.000Z",
        version: 1,
      };
      localStorage.setItem(
        CONSENT_STORAGE_KEY,
        JSON.stringify(declinedConsent),
      );

      initAnalytics(baseConfig);

      expect(() => {
        identify("user-123");
      }).not.toThrow();
    });
  });

  describe("resetAnalytics", () => {
    it("clears user data from state", () => {
      const logSpy = vi.spyOn(console, "log").mockReturnValue();

      initAnalytics({ ...baseConfig, debug: true });
      identify("user-123", { email: "test@example.com" });

      expect(getAnalyticsState()?.userId).toBe("user-123");

      resetAnalytics();

      expect(getAnalyticsState()?.userId).toBeUndefined();
      expect(getAnalyticsState()?.traits).toBeUndefined();
      expect(logSpy).toHaveBeenCalledWith("[analytics:reset]", undefined);

      logSpy.mockRestore();
    });

    it("does nothing before initialization", () => {
      expect(() => {
        resetAnalytics();
      }).not.toThrow();
    });
  });

  describe("blocked initAnalytics", () => {
    it("drops events queued before an init blocked by declined consent", () => {
      stored(false);
      track("before_decision");
      trackPage({ path: "/before" });
      initAnalytics(baseConfig);

      stored(true);
      const logSpy = vi.spyOn(console, "log").mockReturnValue();
      enableAnalytics({ ...baseConfig, debug: true });

      expect(isAnalyticsEnabled()).toBe(true);
      expect(logSpy).toHaveBeenCalledWith("[analytics:init]", {
        app: "test-app",
        version: 1,
      });
      expect(logSpy).not.toHaveBeenCalledWith(
        "[analytics:track]",
        expect.anything(),
      );
      expect(logSpy).not.toHaveBeenCalledWith(
        "[analytics:page]",
        expect.anything(),
      );
    });

    it("drops events queued before an init blocked by Do Not Track", () => {
      setDoNotTrack("1");
      track("before_decision");
      initAnalytics(baseConfig);

      clearDoNotTrack();
      const logSpy = vi.spyOn(console, "log").mockReturnValue();
      enableAnalytics({ ...baseConfig, debug: true });

      expect(isAnalyticsEnabled()).toBe(true);
      expect(logSpy).not.toHaveBeenCalledWith(
        "[analytics:track]",
        expect.anything(),
      );
    });
  });

  describe("stored consent with full storage (writes throw, reads work)", () => {
    it("a stored decline blocks initAnalytics and drops queued events", () => {
      const setItemSpy = storeThenFill(false);
      track("before_decision");
      trackPage({ path: "/before" });
      initAnalytics(baseConfig);

      expect(isAnalyticsEnabled()).toBe(false);

      // Free the storage and remove the decline: enabling now flushes nothing.
      setItemSpy.mockRestore();
      localStorage.removeItem(CONSENT_STORAGE_KEY);
      const logSpy = vi.spyOn(console, "log").mockReturnValue();
      enableAnalytics({ ...baseConfig, debug: true });

      expect(isAnalyticsEnabled()).toBe(true);
      expect(logSpy).not.toHaveBeenCalledWith(
        "[analytics:track]",
        expect.anything(),
      );
      expect(logSpy).not.toHaveBeenCalledWith(
        "[analytics:page]",
        expect.anything(),
      );
    });

    it("a stored accept still lets initAnalytics start", () => {
      storeThenFill(true);
      initAnalytics(baseConfig);

      expect(isAnalyticsEnabled()).toBe(true);
    });
  });

  describe("enableAnalytics / disableAnalytics", () => {
    it("enableAnalytics initializes when previously blocked", () => {
      const declinedConsent: ConsentState = {
        analytics: false,
        functional: true,
        timestamp: "2025-01-01T00:00:00.000Z",
        version: 1,
      };
      localStorage.setItem(
        CONSENT_STORAGE_KEY,
        JSON.stringify(declinedConsent),
      );

      initAnalytics(baseConfig);

      expect(isAnalyticsEnabled()).toBe(false);

      // Clear declined consent
      localStorage.removeItem(CONSENT_STORAGE_KEY);

      enableAnalytics(baseConfig);

      expect(isAnalyticsEnabled()).toBe(true);
    });

    it("enableAnalytics does not re-enable when Do Not Track is set", () => {
      setDoNotTrack("1");

      initAnalytics(baseConfig);

      expect(isAnalyticsEnabled()).toBe(false);

      enableAnalytics(baseConfig);

      // Should still be blocked due to DNT
      expect(isAnalyticsEnabled()).toBe(false);
    });

    it("disableAnalytics blocks tracking", () => {
      initAnalytics(baseConfig);

      expect(isAnalyticsEnabled()).toBe(true);

      disableAnalytics();

      expect(isAnalyticsEnabled()).toBe(false);
    });

    it("disableAnalytics clears event queue", () => {
      // Queue some events
      track("event1");
      track("event2");

      disableAnalytics();

      // Initialize - queued events should not be processed
      const logSpy = vi.spyOn(console, "log").mockReturnValue();

      initAnalytics({ ...baseConfig, debug: true });

      // Should not have logged any queued events (queue was cleared by disableAnalytics)
      expect(logSpy).not.toHaveBeenCalledWith(
        "[analytics:track]",
        expect.objectContaining({ name: "event1" }),
      );
      expect(logSpy).not.toHaveBeenCalledWith(
        "[analytics:track]",
        expect.objectContaining({ name: "event2" }),
      );

      logSpy.mockRestore();
    });
  });

  describe("getAnalyticsState", () => {
    it("returns undefined before initialization", () => {
      expect(getAnalyticsState()).toBeUndefined();
    });

    it("returns analytics state after initialization", () => {
      initAnalytics(baseConfig);

      const state = getAnalyticsState();
      expect(state).toBeDefined();
      expect(state?.app).toBe("test-app");
    });

    it("keeps state keys in the order they are set and leaves unset ones out", () => {
      vi.spyOn(console, "log").mockReturnValue();

      initAnalytics({ app: "test-app", debug: true, version: 2 });
      expect(stateKeys()).toEqual(["app", "debug", "version"]);

      identify("user-1", { plan: "pro" });
      expect(stateKeys()).toEqual([
        "app",
        "debug",
        "version",
        "userId",
        "traits",
      ]);

      resetAnalytics();
      expect(stateKeys()).toEqual(["app", "debug", "version"]);

      identify("user-2");
      expect(stateKeys()).toEqual(["app", "debug", "version", "userId"]);
    });

    it("leaves debug and version out of the state when the config has none", () => {
      initAnalytics({ app: "test-app" });

      expect(stateKeys()).toEqual(["app"]);
    });
  });

  describe("tutorial tracking helpers", () => {
    const baseTutorialProps = {
      locale: "en",
      // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key
      tutorial_id: "test-tutorial",
      // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key
      tutorial_title: "Test Tutorial",
    };

    let logSpy: LogSpy;

    beforeEach(() => {
      logSpy = vi.spyOn(console, "log").mockReturnValue();
      initAnalytics({ ...baseConfig, debug: true });
    });

    afterEach(() => {
      logSpy.mockRestore();
    });

    it("trackTutorialStart tracks tutorial_start event", () => {
      const properties = {
        ...baseTutorialProps,
        // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key
        total_sections: 5,
      };
      const expected = { ...properties };

      trackTutorialStart(properties);

      expect(logSpy).toHaveBeenCalledWith("[analytics:track]", {
        name: "tutorial_start",
        properties: expected,
      });
    });

    it("trackSectionView tracks tutorial_section_view event", () => {
      const properties = {
        ...baseTutorialProps,
        // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key
        section_id: "section-1",
        // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key
        section_index: 0,
        // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key
        total_sections: 5,
      };
      const expected = { ...properties };

      trackSectionView(properties);

      expect(logSpy).toHaveBeenCalledWith("[analytics:track]", {
        name: "tutorial_section_view",
        properties: expected,
      });
    });

    it("trackSectionComplete tracks tutorial_section_complete event", () => {
      const properties = {
        ...baseTutorialProps,
        // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key
        completion_percent: 20,
        // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key
        section_id: "section-1",
        // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key
        section_index: 0,
      };
      const expected = { ...properties };

      trackSectionComplete(properties);

      expect(logSpy).toHaveBeenCalledWith("[analytics:track]", {
        name: "tutorial_section_complete",
        properties: expected,
      });
    });

    it("trackTutorialComplete tracks tutorial_complete event", () => {
      const properties = {
        ...baseTutorialProps,
        // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key
        completion_percent: 100,
        // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key
        total_sections: 5,
      };
      const expected = { ...properties };

      trackTutorialComplete(properties);

      expect(logSpy).toHaveBeenCalledWith("[analytics:track]", {
        name: "tutorial_complete",
        properties: expected,
      });
    });

    it("trackTutorialNavigation tracks tutorial_navigation event", () => {
      const properties = {
        ...baseTutorialProps,
        // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key
        navigation_type: "next",
        // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key
        section_id: "section-2",
      } satisfies Parameters<typeof trackTutorialNavigation>[0];
      const expected = { ...properties };

      trackTutorialNavigation(properties);

      expect(logSpy).toHaveBeenCalledWith("[analytics:track]", {
        name: "tutorial_navigation",
        properties: expected,
      });
    });

    it("trackTimeSpent tracks tutorial_time_spent event", () => {
      const properties = {
        ...baseTutorialProps,
        // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key
        section_id: "section-1",
        // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key
        time_spent_seconds: 120,
      };
      const expected = { ...properties };

      trackTimeSpent(properties);

      expect(logSpy).toHaveBeenCalledWith("[analytics:track]", {
        name: "tutorial_time_spent",
        properties: expected,
      });
    });

    it("trackTutorialNavigation supports all navigation types", () => {
      const navTypes: ("keyboard" | "next" | "prev" | "toc")[] = [
        "keyboard",
        "next",
        "prev",
        "toc",
      ];

      navTypes.forEach((navType) => {
        const properties = {
          ...baseTutorialProps,
          // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key
          navigation_type: navType,
          // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key
          section_id: "section-1",
        };
        const expected = { ...properties };

        trackTutorialNavigation(properties);

        expect(logSpy).toHaveBeenCalledWith("[analytics:track]", {
          name: "tutorial_navigation",
          properties: expected,
        });
      });
    });
  });

  describe("consent lifecycle integration", () => {
    it("queued events are permanently lost after disable/enable cycle (AC-15)", () => {
      const logSpy = vi.spyOn(console, "log").mockReturnValue();

      track("queued_event_1", { data: "before_decline" });
      track("queued_event_2", { data: "before_decline" });

      disableAnalytics();

      localStorage.removeItem(CONSENT_STORAGE_KEY);

      enableAnalytics({ ...baseConfig, debug: true });

      expect(logSpy).not.toHaveBeenCalledWith(
        "[analytics:track]",
        expect.objectContaining({ name: "queued_event_1" }),
      );
      expect(logSpy).not.toHaveBeenCalledWith(
        "[analytics:track]",
        expect.objectContaining({ name: "queued_event_2" }),
      );

      logSpy.mockRestore();
    });

    it("PII persists in analyticsState after disableAnalytics (AC-13)", () => {
      // KNOWN LIMITATION (GDPR Art. 17): disableAnalytics() does not clear
      // in-memory userId/traits. Callers must trigger a page reload or call
      // resetAnalytics() to purge PII after consent revocation.
      initAnalytics({ ...baseConfig, debug: true });
      identify("user-123", { email: "test@example.com" });

      expect(getAnalyticsState()?.userId).toBe("user-123");
      expect(getAnalyticsState()?.traits).toEqual({
        email: "test@example.com",
      });

      disableAnalytics();

      expect(getAnalyticsState()?.userId).toBe("user-123");
      expect(getAnalyticsState()?.traits).toEqual({
        email: "test@example.com",
      });
    });

    it("enableAnalytics does nothing when not blocked (no-op)", () => {
      initAnalytics(baseConfig);
      expect(isAnalyticsEnabled()).toBe(true);

      enableAnalytics(baseConfig);

      expect(isAnalyticsEnabled()).toBe(true);
    });
  });

  describe("pre-init queue limit", () => {
    // Each test below starts with a limit above the queued count, so the trim
    // in initAnalytics cannot hide a missing cap at queue time.
    it("flushes only the first 100 of 101 events queued before init, in order", () => {
      times(101, (index) => {
        track(`event_${index}`);
      });
      const logSpy = vi.spyOn(console, "log").mockReturnValue();

      initAnalytics({ ...baseConfig, debug: true, maxQueuedEvents: 200 });

      expect(flushedEvents(logSpy)).toEqual(
        Array.from({ length: 100 }, (_, index) => `track:event_${index}`),
      );
    });

    it("defaults to DEFAULT_MAX_QUEUED_EVENTS, which is 100", () => {
      expect(DEFAULT_MAX_QUEUED_EVENTS).toBe(100);
    });

    it("shares one limit between trackPage and track, keeping their order", () => {
      times(101, (index) => {
        if (index % 2 === 0) trackPage({ path: `/p${index}` });
        else track(`event_${index}`);
      });
      const logSpy = vi.spyOn(console, "log").mockReturnValue();

      initAnalytics({ ...baseConfig, debug: true, maxQueuedEvents: 200 });

      expect(flushedEvents(logSpy)).toEqual(
        Array.from({ length: 100 }, (_, index) =>
          index % 2 === 0 ? `page:/p${index}` : `track:event_${index}`,
        ),
      );
    });

    it.each([
      [0, []],
      [3, ["track:event_0", "page:/p1", "track:event_2"]],
    ])(
      "initAnalytics with maxQueuedEvents %i trims the queue to that many events",
      (limit, expected) => {
        track("event_0");
        trackPage({ path: "/p1" });
        track("event_2");
        track("event_3");
        const logSpy = vi.spyOn(console, "log").mockReturnValue();

        initAnalytics({ ...baseConfig, debug: true, maxQueuedEvents: limit });

        expect(flushedEvents(logSpy)).toEqual(expected);
        expect(isAnalyticsEnabled()).toBe(true);
      },
    );

    it("queues nothing after a limit of 0 is set", () => {
      setMaxQueuedEvents(0);
      track("dropped");
      trackPage({ path: "/dropped" });
      const logSpy = vi.spyOn(console, "log").mockReturnValue();

      initAnalytics({ ...baseConfig, debug: true, maxQueuedEvents: 200 });

      expect(flushedEvents(logSpy)).toEqual([]);
    });

    it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53, "5"])(
      "falls back to the default for the invalid value %s",
      (invalid) => {
        setMaxQueuedEvents(invalid as number);
        times(101, (index) => {
          track(`event_${index}`);
        });
        const logSpy = vi.spyOn(console, "log").mockReturnValue();

        initAnalytics({ ...baseConfig, debug: true, maxQueuedEvents: 200 });

        expect(flushedEvents(logSpy)).toEqual(
          Array.from({ length: 100 }, (_, index) => `track:event_${index}`),
        );
      },
    );

    it("raising the limit later does not recover dropped events", () => {
      setMaxQueuedEvents(2);
      times(5, (index) => {
        track(`event_${index}`);
      });
      setMaxQueuedEvents(10);
      const logSpy = vi.spyOn(console, "log").mockReturnValue();

      initAnalytics({ ...baseConfig, debug: true, maxQueuedEvents: 10 });

      expect(flushedEvents(logSpy)).toEqual(["track:event_0", "track:event_1"]);
    });

    it("does not limit events tracked after init", () => {
      const logSpy = vi.spyOn(console, "log").mockReturnValue();
      initAnalytics({ ...baseConfig, debug: true, maxQueuedEvents: 1 });

      times(150, (index) => {
        track(`event_${index}`);
      });
      trackPage({ path: "/after" });

      expect(flushedEvents(logSpy)).toHaveLength(151);
    });

    it("_resetAnalyticsState restores the default limit", () => {
      setMaxQueuedEvents(2);
      _resetAnalyticsState();
      times(5, (index) => {
        track(`event_${index}`);
      });
      const logSpy = vi.spyOn(console, "log").mockReturnValue();

      initAnalytics({ ...baseConfig, debug: true, maxQueuedEvents: 4 });

      expect(flushedEvents(logSpy)).toEqual([
        "track:event_0",
        "track:event_1",
        "track:event_2",
        "track:event_3",
      ]);
    });

    it("a blocked init still drops the queue", () => {
      setDoNotTrack("1");
      track("event_0");
      initAnalytics({ ...baseConfig, maxQueuedEvents: 5 });

      clearDoNotTrack();
      const logSpy = vi.spyOn(console, "log").mockReturnValue();
      enableAnalytics({ ...baseConfig, debug: true, maxQueuedEvents: 5 });

      expect(isAnalyticsEnabled()).toBe(true);
      expect(flushedEvents(logSpy)).toEqual([]);
    });
  });

  describe("blocked after init", () => {
    let logSpy: LogSpy;

    beforeEach(() => {
      logSpy = vi.spyOn(console, "log").mockReturnValue();
      initAnalytics({ ...baseConfig, debug: true });
      disableAnalytics();
      logSpy.mockClear();
    });

    it("track, trackPage and identify log nothing after disableAnalytics", () => {
      track("while_blocked");
      trackPage({ path: "/while-blocked" });
      identify("user-1");

      expect(logSpy).not.toHaveBeenCalled();
      expect(getAnalyticsState()?.userId).toBeUndefined();
    });
  });

  describe("public state edge cases", () => {
    it("isAnalyticsEnabled is false before initialization", () => {
      expect(isAnalyticsEnabled()).toBe(false);
    });

    it("getAnalyticsState stays undefined after a blocked init", () => {
      setDoNotTrack("yes");
      initAnalytics(baseConfig);

      expect(getAnalyticsState()).toBeUndefined();
    });

    it("identify ignores non-string user ids", () => {
      initAnalytics(baseConfig);
      identify(42 as unknown as string);
      identify(undefined as unknown as string);

      expect(getAnalyticsState()?.userId).toBeUndefined();
    });

    it("identify before initialization is not queued", () => {
      identify("early-user");
      initAnalytics(baseConfig);

      expect(getAnalyticsState()?.userId).toBeUndefined();
    });

    it("enableAnalytics stays blocked while stored consent declines", () => {
      const declined: ConsentState = {
        analytics: false,
        functional: true,
        timestamp: "2025-01-01T00:00:00.000Z",
        version: 1,
      };
      localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(declined));
      initAnalytics(baseConfig);

      enableAnalytics(baseConfig);

      expect(isAnalyticsEnabled()).toBe(false);
    });
  });

  describe("tutorial helpers before init and while blocked", () => {
    const base = {
      locale: "en",
      // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key
      tutorial_id: "intro",
      // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key
      tutorial_title: "Intro",
    };
    const helpers: [string, () => void][] = [
      [
        "tutorial_start",
        () => {
          trackTutorialStart(base);
        },
      ],
      [
        "tutorial_section_view",
        () => {
          trackSectionView(base);
        },
      ],
      [
        "tutorial_section_complete",
        () => {
          trackSectionComplete(base);
        },
      ],
      [
        "tutorial_complete",
        () => {
          trackTutorialComplete(base);
        },
      ],
      [
        "tutorial_navigation",
        () => {
          // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key
          trackTutorialNavigation({ ...base, navigation_type: "toc" });
        },
      ],
      [
        "tutorial_time_spent",
        () => {
          // eslint-disable-next-line @typescript-eslint/naming-convention -- published TutorialEventProperties key
          trackTimeSpent({ ...base, time_spent_seconds: 5 });
        },
      ],
    ];

    it.each(helpers)(
      "%s is queued before init and dropped while blocked",
      (name, call) => {
        const logSpy = vi.spyOn(console, "log").mockReturnValue();
        call();
        initAnalytics({ ...baseConfig, debug: true });
        expect(logSpy).toHaveBeenCalledWith("[analytics:track]", {
          name,
          properties: expect.objectContaining(base),
        });

        disableAnalytics();
        logSpy.mockClear();
        call();
        expect(logSpy).not.toHaveBeenCalled();
      },
    );
  });

  describe("queued page view flush", () => {
    it("processQueue flushes queued page views via __page__ debug path (AC-5)", () => {
      const logSpy = vi.spyOn(console, "log").mockReturnValue();

      trackPage({ path: "/queued-page" });

      initAnalytics({ ...baseConfig, debug: true });

      expect(logSpy).toHaveBeenCalledWith("[analytics:page]", {
        path: "/queued-page",
      });

      logSpy.mockRestore();
    });

    it("processQueue flushes both page views and regular events", () => {
      const logSpy = vi.spyOn(console, "log").mockReturnValue();

      track("regular_event", { key: "value" });
      trackPage({ path: "/test-page" });

      initAnalytics({ ...baseConfig, debug: true });

      expect(logSpy).toHaveBeenCalledWith("[analytics:track]", {
        name: "regular_event",
        properties: { key: "value" },
      });
      expect(logSpy).toHaveBeenCalledWith("[analytics:page]", {
        path: "/test-page",
      });

      logSpy.mockRestore();
    });
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

describe("analytics", () => {
  const baseConfig = { app: "test-app", version: 1 };

  beforeEach(() => {
    localStorage.clear();
    _resetAnalyticsState();
    vi.restoreAllMocks();

    // Reset navigator.doNotTrack
    Object.defineProperty(navigator, "doNotTrack", {
      configurable: true,
      value: null,
      writable: true,
    });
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
      Object.defineProperty(navigator, "doNotTrack", {
        configurable: true,
        value: "1",
        writable: true,
      });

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
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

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
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

      initAnalytics({ ...baseConfig, debug: true });
      logSpy.mockClear();
      track("");
      track(undefined as unknown as string);

      expect(logSpy).not.toHaveBeenCalled();
    });

    it("does not queue invalid event names before initialization", () => {
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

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
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

      initAnalytics({ ...baseConfig, debug: true });

      track("test_event", { value: 123 });

      expect(logSpy).toHaveBeenCalledWith("[analytics:track]", {
        name: "test_event",
        properties: { value: 123 },
      });

      logSpy.mockRestore();
    });

    it("processes queued events on initialization", () => {
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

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
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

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
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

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
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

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
    const stored = (analytics: boolean): void => {
      const consent: ConsentState = {
        analytics,
        functional: true,
        timestamp: "2025-01-01T00:00:00.000Z",
        version: 1,
      };
      localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(consent));
    };
    const setDoNotTrack = (value: null | string): void => {
      Object.defineProperty(navigator, "doNotTrack", {
        configurable: true,
        value,
        writable: true,
      });
    };

    it("drops events queued before an init blocked by declined consent", () => {
      stored(false);
      track("before_decision");
      trackPage({ path: "/before" });
      initAnalytics(baseConfig);

      stored(true);
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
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

      setDoNotTrack(null);
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      enableAnalytics({ ...baseConfig, debug: true });

      expect(isAnalyticsEnabled()).toBe(true);
      expect(logSpy).not.toHaveBeenCalledWith(
        "[analytics:track]",
        expect.anything(),
      );
    });
  });

  describe("stored consent with full storage (writes throw, reads work)", () => {
    const storeThenFill = (analytics: boolean) => {
      const consent: ConsentState = {
        analytics,
        functional: true,
        timestamp: "2025-01-01T00:00:00.000Z",
        version: 1,
      };
      localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(consent));
      return vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new DOMException(
          "The quota has been exceeded.",
          "QuotaExceededError",
        );
      });
    };

    it("a stored decline blocks initAnalytics and drops queued events", () => {
      const setItemSpy = storeThenFill(false);
      track("before_decision");
      trackPage({ path: "/before" });
      initAnalytics(baseConfig);

      expect(isAnalyticsEnabled()).toBe(false);

      // Free the storage and remove the decline: enabling now flushes nothing.
      setItemSpy.mockRestore();
      localStorage.removeItem(CONSENT_STORAGE_KEY);
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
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
      Object.defineProperty(navigator, "doNotTrack", {
        configurable: true,
        value: "1",
        writable: true,
      });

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
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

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
  });

  describe("tutorial tracking helpers", () => {
    const baseTutorialProps = {
      locale: "en",
      tutorial_id: "test-tutorial",
      tutorial_title: "Test Tutorial",
    };

    let logSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      initAnalytics({ ...baseConfig, debug: true });
    });

    afterEach(() => {
      logSpy.mockRestore();
    });

    it("trackTutorialStart tracks tutorial_start event", () => {
      trackTutorialStart({
        ...baseTutorialProps,
        total_sections: 5,
      });

      expect(logSpy).toHaveBeenCalledWith("[analytics:track]", {
        name: "tutorial_start",
        properties: {
          locale: "en",
          total_sections: 5,
          tutorial_id: "test-tutorial",
          tutorial_title: "Test Tutorial",
        },
      });
    });

    it("trackSectionView tracks tutorial_section_view event", () => {
      trackSectionView({
        ...baseTutorialProps,
        section_id: "section-1",
        section_index: 0,
        total_sections: 5,
      });

      expect(logSpy).toHaveBeenCalledWith("[analytics:track]", {
        name: "tutorial_section_view",
        properties: {
          locale: "en",
          section_id: "section-1",
          section_index: 0,
          total_sections: 5,
          tutorial_id: "test-tutorial",
          tutorial_title: "Test Tutorial",
        },
      });
    });

    it("trackSectionComplete tracks tutorial_section_complete event", () => {
      trackSectionComplete({
        ...baseTutorialProps,
        completion_percent: 20,
        section_id: "section-1",
        section_index: 0,
      });

      expect(logSpy).toHaveBeenCalledWith("[analytics:track]", {
        name: "tutorial_section_complete",
        properties: {
          completion_percent: 20,
          locale: "en",
          section_id: "section-1",
          section_index: 0,
          tutorial_id: "test-tutorial",
          tutorial_title: "Test Tutorial",
        },
      });
    });

    it("trackTutorialComplete tracks tutorial_complete event", () => {
      trackTutorialComplete({
        ...baseTutorialProps,
        completion_percent: 100,
        total_sections: 5,
      });

      expect(logSpy).toHaveBeenCalledWith("[analytics:track]", {
        name: "tutorial_complete",
        properties: {
          completion_percent: 100,
          locale: "en",
          total_sections: 5,
          tutorial_id: "test-tutorial",
          tutorial_title: "Test Tutorial",
        },
      });
    });

    it("trackTutorialNavigation tracks tutorial_navigation event", () => {
      trackTutorialNavigation({
        ...baseTutorialProps,
        navigation_type: "next",
        section_id: "section-2",
      });

      expect(logSpy).toHaveBeenCalledWith("[analytics:track]", {
        name: "tutorial_navigation",
        properties: {
          locale: "en",
          navigation_type: "next",
          section_id: "section-2",
          tutorial_id: "test-tutorial",
          tutorial_title: "Test Tutorial",
        },
      });
    });

    it("trackTimeSpent tracks tutorial_time_spent event", () => {
      trackTimeSpent({
        ...baseTutorialProps,
        section_id: "section-1",
        time_spent_seconds: 120,
      });

      expect(logSpy).toHaveBeenCalledWith("[analytics:track]", {
        name: "tutorial_time_spent",
        properties: {
          locale: "en",
          section_id: "section-1",
          time_spent_seconds: 120,
          tutorial_id: "test-tutorial",
          tutorial_title: "Test Tutorial",
        },
      });
    });

    it("trackTutorialNavigation supports all navigation types", () => {
      const navTypes: ("keyboard" | "next" | "prev" | "toc")[] = [
        "keyboard",
        "next",
        "prev",
        "toc",
      ];

      for (const navType of navTypes) {
        trackTutorialNavigation({
          ...baseTutorialProps,
          navigation_type: navType,
          section_id: "section-1",
        });

        expect(logSpy).toHaveBeenCalledWith("[analytics:track]", {
          name: "tutorial_navigation",
          properties: expect.objectContaining({ navigation_type: navType }),
        });
      }
    });
  });

  describe("consent lifecycle integration", () => {
    it("queued events are permanently lost after disable/enable cycle (AC-15)", () => {
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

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
    /** Events logged by the flush, as "track:<name>" or "page:<path>". */
    const flushedEvents = (logSpy: ReturnType<typeof vi.spyOn>): string[] =>
      (logSpy.mock.calls as unknown[][]).flatMap(([label, data]) => {
        if (label === "[analytics:track]")
          return [`track:${(data as { name: string }).name}`];
        if (label === "[analytics:page]")
          return [`page:${String((data as { path: unknown }).path)}`];
        return [];
      });

    // Each test below starts with a limit above the queued count, so the trim
    // in initAnalytics cannot hide a missing cap at queue time.
    it("flushes only the first 100 of 101 events queued before init, in order", () => {
      for (let index = 0; index < 101; index++) track(`event_${index}`);
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

      initAnalytics({ ...baseConfig, debug: true, maxQueuedEvents: 200 });

      expect(flushedEvents(logSpy)).toEqual(
        Array.from({ length: 100 }, (_, index) => `track:event_${index}`),
      );
    });

    it("defaults to DEFAULT_MAX_QUEUED_EVENTS, which is 100", () => {
      expect(DEFAULT_MAX_QUEUED_EVENTS).toBe(100);
    });

    it("shares one limit between trackPage and track, keeping their order", () => {
      for (let index = 0; index < 101; index++) {
        if (index % 2 === 0) trackPage({ path: `/p${index}` });
        else track(`event_${index}`);
      }
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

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
        const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

        initAnalytics({ ...baseConfig, debug: true, maxQueuedEvents: limit });

        expect(flushedEvents(logSpy)).toEqual(expected);
        expect(isAnalyticsEnabled()).toBe(true);
      },
    );

    it("queues nothing after a limit of 0 is set", () => {
      setMaxQueuedEvents(0);
      track("dropped");
      trackPage({ path: "/dropped" });
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

      initAnalytics({ ...baseConfig, debug: true, maxQueuedEvents: 200 });

      expect(flushedEvents(logSpy)).toEqual([]);
    });

    it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53, "5"])(
      "falls back to the default for the invalid value %s",
      (invalid) => {
        setMaxQueuedEvents(invalid as number);
        for (let index = 0; index < 101; index++) track(`event_${index}`);
        const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

        initAnalytics({ ...baseConfig, debug: true, maxQueuedEvents: 200 });

        expect(flushedEvents(logSpy)).toEqual(
          Array.from({ length: 100 }, (_, index) => `track:event_${index}`),
        );
      },
    );

    it("raising the limit later does not recover dropped events", () => {
      setMaxQueuedEvents(2);
      for (let index = 0; index < 5; index++) track(`event_${index}`);
      setMaxQueuedEvents(10);
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

      initAnalytics({ ...baseConfig, debug: true, maxQueuedEvents: 10 });

      expect(flushedEvents(logSpy)).toEqual(["track:event_0", "track:event_1"]);
    });

    it("does not limit events tracked after init", () => {
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      initAnalytics({ ...baseConfig, debug: true, maxQueuedEvents: 1 });

      for (let index = 0; index < 150; index++) track(`event_${index}`);
      trackPage({ path: "/after" });

      expect(flushedEvents(logSpy)).toHaveLength(151);
    });

    it("_resetAnalyticsState restores the default limit", () => {
      setMaxQueuedEvents(2);
      _resetAnalyticsState();
      for (let index = 0; index < 5; index++) track(`event_${index}`);
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

      initAnalytics({ ...baseConfig, debug: true, maxQueuedEvents: 4 });

      expect(flushedEvents(logSpy)).toEqual([
        "track:event_0",
        "track:event_1",
        "track:event_2",
        "track:event_3",
      ]);
    });

    it("a blocked init still drops the queue", () => {
      Object.defineProperty(navigator, "doNotTrack", {
        configurable: true,
        value: "1",
        writable: true,
      });
      track("event_0");
      initAnalytics({ ...baseConfig, maxQueuedEvents: 5 });

      Object.defineProperty(navigator, "doNotTrack", {
        configurable: true,
        value: null,
        writable: true,
      });
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      enableAnalytics({ ...baseConfig, debug: true, maxQueuedEvents: 5 });

      expect(isAnalyticsEnabled()).toBe(true);
      expect(flushedEvents(logSpy)).toEqual([]);
    });
  });

  describe("blocked after init", () => {
    let logSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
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
      Object.defineProperty(navigator, "doNotTrack", {
        configurable: true,
        value: "yes",
        writable: true,
      });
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
      tutorial_id: "intro",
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
          trackTutorialNavigation({ ...base, navigation_type: "toc" });
        },
      ],
      [
        "tutorial_time_spent",
        () => {
          trackTimeSpent({ ...base, time_spent_seconds: 5 });
        },
      ],
    ];

    it.each(helpers)(
      "%s is queued before init and dropped while blocked",
      (name, call) => {
        const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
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
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

      trackPage({ path: "/queued-page" });

      initAnalytics({ ...baseConfig, debug: true });

      expect(logSpy).toHaveBeenCalledWith("[analytics:page]", {
        path: "/queued-page",
      });

      logSpy.mockRestore();
    });

    it("processQueue flushes both page views and regular events", () => {
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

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

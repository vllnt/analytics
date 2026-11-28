// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  _resetAnalyticsState,
  getAnalyticsState,
  identify,
  initAnalytics,
  isAnalyticsEnabled,
  resetAnalytics,
  track,
  trackPage,
} from "../analytics";
import {
  clearConsent,
  CONSENT_COOKIE_NAME,
  createAcceptAllConsent,
  getConsentFromCookie,
  isDoNotTrackEnabled,
  isStorageAvailable,
  loadConsent,
  saveConsent,
} from "../consent";

describe("SSR safety (node environment)", () => {
  beforeEach(() => {
    _resetAnalyticsState();
  });

  afterEach(() => {
    _resetAnalyticsState();
    vi.restoreAllMocks();
  });

  describe("analytics functions return early without window", () => {
    it("track returns early in SSR (AC-16)", () => {
      expect(() => {
        track("test_event", { key: "value" });
      }).not.toThrow();
    });

    it("trackPage returns early in SSR (AC-16)", () => {
      expect(() => {
        trackPage({ path: "/test" });
      }).not.toThrow();
    });

    it("identify returns early in SSR (AC-16)", () => {
      expect(() => {
        identify("user-123", { name: "test" });
      }).not.toThrow();
    });

    it("resetAnalytics returns early in SSR (AC-16)", () => {
      expect(() => {
        resetAnalytics();
      }).not.toThrow();
    });

    it("analytics state is not affected by SSR calls", () => {
      track("ssr_event");
      trackPage({ path: "/ssr" });
      identify("ssr-user");
      resetAnalytics();

      expect(getAnalyticsState()).toBeUndefined();
      expect(isAnalyticsEnabled()).toBe(false);
    });

    it("track and trackPage queue nothing in SSR, so a later init flushes nothing", () => {
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      track("ssr_event");
      trackPage({ path: "/ssr" });

      initAnalytics({ app: "ssr", debug: true });

      const logged = logSpy.mock.calls.map(([label]) => String(label));
      expect(logged).toContain("[analytics:init]");
      expect(logged).not.toContain("[analytics:track]");
      expect(logged).not.toContain("[analytics:page]");
    });
  });

  describe("consent functions return safe defaults without window", () => {
    it("isStorageAvailable returns false in SSR (AC-17)", () => {
      expect(isStorageAvailable()).toBe(false);
    });

    it("isDoNotTrackEnabled returns false in SSR (AC-17)", () => {
      expect(isDoNotTrackEnabled()).toBe(false);
    });

    it("loadConsent returns null and saveConsent and clearConsent do nothing in SSR", () => {
      expect(() => {
        saveConsent(createAcceptAllConsent());
        clearConsent();
      }).not.toThrow();
      expect(loadConsent()).toBe(null);
    });

    it("getConsentFromCookie parses a Cookie header in SSR", () => {
      expect(getConsentFromCookie(`a=b; ${CONSENT_COOKIE_NAME}=1`)).toBe(true);
    });
  });
});

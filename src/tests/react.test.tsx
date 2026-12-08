import { type ReactNode, useEffect } from "react";

import { act, render, renderHook, waitFor } from "@testing-library/react";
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
  initAnalytics,
  isAnalyticsEnabled,
  track,
  trackPage,
} from "../analytics";
import { CONSENT_STORAGE_KEY, loadConsent } from "../consent";
import { AnalyticsProvider, useAnalytics, useConsent } from "../react";
import type { AnalyticsConfig, ConsentState } from "../types";

import { times } from "./helpers";

const baseConfig = { app: "test-app", version: 1 };

/** A test wrapper that renders its children inside `AnalyticsProvider`. */
function wrapper(config: AnalyticsConfig = baseConfig) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <AnalyticsProvider config={config}>{children}</AnalyticsProvider>;
  };
}

/** Queues `count` events from a child's mount effect; event 1 is a page view. */
function QueueOnMount({ count }: { count: number }) {
  useEffect(() => {
    times(count, (index) => {
      if (index === 1) trackPage({ path: "/p1" });
      else track(`event_${index}`);
    });
  }, [count]);
  return null;
}

/** Queues 120 events from a child's mount effect. */
function Queue120() {
  useEffect(() => {
    times(120, (index) => {
      track(`event_${index}`);
    });
  }, []);
  return null;
}

/** The names or paths of the first `length` events `QueueOnMount` queues. */
const firstEvents = (length: number): string[] =>
  Array.from({ length }, (_, index) =>
    index === 1 ? "/p1" : `event_${index}`,
  );

function AcceptButton() {
  const { acceptAll } = useAnalytics();
  return (
    <button onClick={acceptAll} type="button">
      accept
    </button>
  );
}

/** Event names and page paths logged by the flush, in order. */
const flushed = (logSpy: MockInstance<typeof console.log>): string[] =>
  (logSpy.mock.calls as unknown[][]).flatMap(([label, data]) => {
    if (label === "[analytics:track]") return [(data as { name: string }).name];
    if (label === "[analytics:page]")
      return [String((data as { path: unknown }).path)];
    return [];
  });

/** Store a consent choice, then make every storage write throw. */
const storeThenFill = (analytics: boolean): ConsentState => {
  const consent: ConsentState = {
    analytics,
    functional: true,
    timestamp: "2025-01-01T00:00:00.000Z",
    version: 1,
  };
  localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(consent));
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException(
      "The quota has been exceeded.",
      "QuotaExceededError",
    );
  });
  return consent;
};

describe("react", () => {
  beforeEach(() => {
    localStorage.clear();
    _resetAnalyticsState();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
    _resetAnalyticsState();
  });

  describe("useConsent", () => {
    it("finishes loading with no consent when storage is empty", async () => {
      const { result } = renderHook(() => useConsent());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.consent).toBe(null);
      expect(result.current.hasResponded).toBe(false);
    });

    it("loads existing consent from localStorage", async () => {
      const storedConsent: ConsentState = {
        analytics: true,
        functional: true,
        timestamp: "2025-01-01T00:00:00.000Z",
        version: 1,
      };
      localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(storedConsent));

      const { result } = renderHook(() => useConsent());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.consent).toEqual(storedConsent);
      expect(result.current.hasResponded).toBe(true);
    });

    it("clears consent when version mismatch", async () => {
      const oldConsent: ConsentState = {
        analytics: true,
        functional: true,
        timestamp: "2025-01-01T00:00:00.000Z",
        version: 1,
      };
      localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(oldConsent));

      const { result } = renderHook(() => useConsent({ consentVersion: 2 }));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.consent).toBe(null);
      expect(result.current.hasResponded).toBe(false);
    });

    it("acceptAll sets analytics and functional to true", async () => {
      const { result } = renderHook(() => useConsent());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        result.current.acceptAll();
      });

      expect(result.current.consent?.analytics).toBe(true);
      expect(result.current.consent?.functional).toBe(true);
      expect(result.current.hasResponded).toBe(true);

      // Verify localStorage
      const stored = JSON.parse(
        localStorage.getItem(CONSENT_STORAGE_KEY) || "{}",
      );
      expect(stored.analytics).toBe(true);
    });

    it("declineAnalytics sets analytics to false", async () => {
      const { result } = renderHook(() => useConsent());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        result.current.declineAnalytics();
      });

      expect(result.current.consent?.analytics).toBe(false);
      expect(result.current.consent?.functional).toBe(true);
      expect(result.current.hasResponded).toBe(true);
    });

    it("updateConsent updates specific category", async () => {
      const { result } = renderHook(() => useConsent());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        result.current.acceptAll();
      });

      act(() => {
        result.current.updateConsent("analytics", false);
      });

      expect(result.current.consent?.analytics).toBe(false);
    });

    it("updateConsent calls in one handler build on each other", () => {
      const { result } = renderHook(() => useConsent());

      // A "save preferences" form that writes every category in one handler.
      act(() => {
        result.current.acceptAll();
        result.current.updateConsent("analytics", false);
        result.current.updateConsent("functional", true);
      });

      expect(result.current.consent?.analytics).toBe(false);
      expect(loadConsent()?.analytics).toBe(false);
    });

    it("updateConsent does nothing when no consent exists", async () => {
      const { result } = renderHook(() => useConsent());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        result.current.updateConsent("analytics", false);
      });

      expect(result.current.consent).toBe(null);
    });

    it("resetConsent clears all state", async () => {
      const storedConsent: ConsentState = {
        analytics: true,
        functional: true,
        timestamp: "2025-01-01T00:00:00.000Z",
        version: 1,
      };
      localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(storedConsent));

      const { result } = renderHook(() => useConsent());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.hasResponded).toBe(true);

      act(() => {
        result.current.resetConsent();
      });

      expect(result.current.consent).toBe(null);
      expect(result.current.hasResponded).toBe(false);
      expect(localStorage.getItem(CONSENT_STORAGE_KEY)).toBe(null);
    });
  });

  describe("AnalyticsProvider", () => {
    it("provides analytics context", async () => {
      const { result } = renderHook(() => useAnalytics(), {
        wrapper: wrapper(),
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.config).toEqual(baseConfig);
    });

    it("loads consent from localStorage", async () => {
      const storedConsent: ConsentState = {
        analytics: true,
        functional: true,
        timestamp: "2025-01-01T00:00:00.000Z",
        version: 1,
      };
      localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(storedConsent));

      const { result } = renderHook(() => useAnalytics(), {
        wrapper: wrapper(),
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.consent).toEqual(storedConsent);
      expect(result.current.hasResponded).toBe(true);
    });

    it("acceptAll saves consent and enables analytics", async () => {
      const { result } = renderHook(() => useAnalytics(), {
        wrapper: wrapper(),
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        result.current.acceptAll();
      });

      expect(result.current.consent?.analytics).toBe(true);
      expect(result.current.hasResponded).toBe(true);
    });

    it("declineAnalytics saves consent and disables analytics", async () => {
      const { result } = renderHook(() => useAnalytics(), {
        wrapper: wrapper(),
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        result.current.declineAnalytics();
      });

      expect(result.current.consent?.analytics).toBe(false);
      expect(result.current.hasResponded).toBe(true);
    });

    it("updateConsent updates and syncs analytics state", async () => {
      const { result } = renderHook(() => useAnalytics(), {
        wrapper: wrapper(),
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        result.current.acceptAll();
      });

      act(() => {
        result.current.updateConsent("analytics", false);
      });

      expect(result.current.consent?.analytics).toBe(false);
    });

    it("resetConsent clears state and disables analytics", async () => {
      const storedConsent: ConsentState = {
        analytics: true,
        functional: true,
        timestamp: "2025-01-01T00:00:00.000Z",
        version: 1,
      };
      localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(storedConsent));

      const { result } = renderHook(() => useAnalytics(), {
        wrapper: wrapper(),
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        result.current.resetConsent();
      });

      expect(result.current.consent).toBe(null);
      expect(result.current.hasResponded).toBe(false);
    });

    it("re-prompts when consent version changes", async () => {
      const oldConsent: ConsentState = {
        analytics: true,
        functional: true,
        timestamp: "2025-01-01T00:00:00.000Z",
        version: 1,
      };
      localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(oldConsent));

      const { result } = renderHook(() => useAnalytics(), {
        wrapper: ({ children }: { children: ReactNode }) => (
          <AnalyticsProvider config={baseConfig} consentVersion={2}>
            {children}
          </AnalyticsProvider>
        ),
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.consent).toBe(null);
      expect(result.current.hasResponded).toBe(false);
    });

    it("updateConsent enables analytics when category is analytics and value is true (AC-S1)", async () => {
      const { result } = renderHook(() => useAnalytics(), {
        wrapper: wrapper(),
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        result.current.acceptAll();
      });

      act(() => {
        result.current.updateConsent("analytics", false);
      });

      expect(result.current.consent?.analytics).toBe(false);

      act(() => {
        result.current.updateConsent("analytics", true);
      });

      expect(result.current.consent?.analytics).toBe(true);
    });

    it("loads stored consent with analytics declined without initializing analytics", async () => {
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

      const { result } = renderHook(() => useAnalytics(), {
        wrapper: wrapper(),
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.consent).toEqual(declinedConsent);
      expect(result.current.hasResponded).toBe(true);
    });

    it("updateConsent with functional category does not toggle analytics", async () => {
      const { result } = renderHook(() => useAnalytics(), {
        wrapper: wrapper(),
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        result.current.acceptAll();
      });

      act(() => {
        result.current.updateConsent("functional", true);
      });

      expect(result.current.consent?.functional).toBe(true);
      expect(result.current.consent?.analytics).toBe(true);
    });

    it("updateConsent calls in one handler keep an analytics opt-out", () => {
      localStorage.setItem(
        CONSENT_STORAGE_KEY,
        JSON.stringify({
          analytics: true,
          functional: true,
          timestamp: "2026-01-01T00:00:00.000Z",
          version: 1,
        }),
      );
      const { result } = renderHook(() => useAnalytics(), {
        wrapper: wrapper(),
      });
      expect(isAnalyticsEnabled()).toBe(true);

      // A "save preferences" form that writes every category in one handler.
      act(() => {
        result.current.updateConsent("analytics", false);
        result.current.updateConsent("functional", true);
      });

      expect(result.current.consent?.analytics).toBe(false);
      expect(loadConsent()?.analytics).toBe(false);
      expect(isAnalyticsEnabled()).toBe(false);
    });

    it("acceptAll then updateConsent in one handler keeps the update", () => {
      const { result } = renderHook(() => useAnalytics(), {
        wrapper: wrapper(),
      });

      act(() => {
        result.current.acceptAll();
        result.current.updateConsent("analytics", false);
      });

      expect(result.current.consent?.analytics).toBe(false);
      expect(loadConsent()?.analytics).toBe(false);
      expect(isAnalyticsEnabled()).toBe(false);
    });

    it("updateConsent does nothing when consent is null (AC-S2)", async () => {
      const { result } = renderHook(() => useAnalytics(), {
        wrapper: wrapper(),
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.consent).toBe(null);

      act(() => {
        result.current.updateConsent("analytics", false);
      });

      expect(result.current.consent).toBe(null);
    });
  });

  describe("consentVersion above 1", () => {
    const providerV2 = ({ children }: { children: ReactNode }) => (
      <AnalyticsProvider config={baseConfig} consentVersion={2}>
        {children}
      </AnalyticsProvider>
    );

    it("AnalyticsProvider keeps an accepted choice on the next mount", () => {
      const first = renderHook(() => useAnalytics(), { wrapper: providerV2 });
      act(() => {
        first.result.current.acceptAll();
      });
      expect(first.result.current.consent?.version).toBe(2);
      first.unmount();

      const second = renderHook(() => useAnalytics(), { wrapper: providerV2 });
      expect(second.result.current.hasResponded).toBe(true);
      expect(second.result.current.consent?.analytics).toBe(true);
    });

    it("AnalyticsProvider keeps a declined choice on the next mount", () => {
      const first = renderHook(() => useAnalytics(), { wrapper: providerV2 });
      act(() => {
        first.result.current.declineAnalytics();
      });
      first.unmount();

      const second = renderHook(() => useAnalytics(), { wrapper: providerV2 });
      expect(second.result.current.hasResponded).toBe(true);
      expect(second.result.current.consent?.analytics).toBe(false);
    });

    it("useConsent keeps the choice on the next mount", () => {
      const first = renderHook(() => useConsent({ consentVersion: 2 }));
      act(() => {
        first.result.current.acceptAll();
      });
      first.unmount();

      const second = renderHook(() => useConsent({ consentVersion: 2 }));
      expect(second.result.current.hasResponded).toBe(true);
      expect(second.result.current.consent?.version).toBe(2);

      act(() => {
        second.result.current.declineAnalytics();
      });
      second.unmount();

      const third = renderHook(() => useConsent({ consentVersion: 2 }));
      expect(third.result.current.consent?.analytics).toBe(false);
      expect(third.result.current.consent?.version).toBe(2);
    });
  });

  describe("stored decline", () => {
    it("AnalyticsProvider drops events instead of queuing them", () => {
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
      const config = { ...baseConfig, debug: true };
      const { result } = renderHook(() => useAnalytics(), {
        wrapper: ({ children }: { children: ReactNode }) => (
          <AnalyticsProvider config={config}>{children}</AnalyticsProvider>
        ),
      });

      track("while_declined");
      const logSpy = vi.spyOn(console, "log").mockReturnValue();
      act(() => {
        result.current.acceptAll();
      });

      expect(isAnalyticsEnabled()).toBe(true);
      expect(logSpy).not.toHaveBeenCalledWith(
        "[analytics:track]",
        expect.anything(),
      );
    });
  });

  describe("maxQueuedEvents", () => {
    // Analytics is started with a second config whose limit is above the
    // queued count, so the trim in initAnalytics cannot hide a missing cap.
    it.each([
      [0, 5, 0],
      [3, 5, 3],
      [-1, 120, 100],
      [2.5, 120, 100],
    ])(
      "AnalyticsProvider applies maxQueuedEvents %s before init (%i queued, %i kept)",
      (limit, queued, kept) => {
        const config = { ...baseConfig, maxQueuedEvents: limit };
        render(
          <AnalyticsProvider config={config}>
            <QueueOnMount count={queued} />
          </AnalyticsProvider>,
        );
        expect(isAnalyticsEnabled()).toBe(false);

        const logSpy = vi.spyOn(console, "log").mockReturnValue();
        initAnalytics({ ...baseConfig, debug: true, maxQueuedEvents: 200 });

        expect(isAnalyticsEnabled()).toBe(true);
        expect(flushed(logSpy)).toEqual(firstEvents(kept));
      },
    );

    it("AnalyticsProvider sets the limit before child effects queue events", () => {
      const config = { ...baseConfig, debug: true, maxQueuedEvents: 150 };
      const view = render(
        <AnalyticsProvider config={config}>
          <Queue120 />
          <AcceptButton />
        </AnalyticsProvider>,
      );

      const logSpy = vi.spyOn(console, "log").mockReturnValue();
      act(() => {
        view.getByRole("button").click();
      });

      expect(flushed(logSpy)).toHaveLength(120);
    });
  });

  describe("AnalyticsProvider blocking", () => {
    const debugConfig = { ...baseConfig, debug: true };
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AnalyticsProvider config={debugConfig}>{children}</AnalyticsProvider>
    );

    it("stays blocked with stored acceptance while Do Not Track is on", () => {
      Object.defineProperty(navigator, "doNotTrack", {
        configurable: true,
        value: "1",
        writable: true,
      });
      localStorage.setItem(
        CONSENT_STORAGE_KEY,
        JSON.stringify({
          analytics: true,
          functional: true,
          timestamp: "2025-01-01T00:00:00.000Z",
          version: 1,
        }),
      );
      try {
        const { result } = renderHook(() => useAnalytics(), { wrapper });

        expect(result.current.consent?.analytics).toBe(true);
        expect(isAnalyticsEnabled()).toBe(false);
      } finally {
        Object.defineProperty(navigator, "doNotTrack", {
          configurable: true,
          value: null,
          writable: true,
        });
      }
    });

    it.each(["declineAnalytics", "resetConsent"] as const)(
      "%s drops queued and later events",
      (action) => {
        const { result } = renderHook(() => useAnalytics(), { wrapper });
        track("before_choice");
        act(() => {
          result.current[action]();
        });
        track("after_choice");

        const logSpy = vi.spyOn(console, "log").mockReturnValue();
        act(() => {
          result.current.acceptAll();
        });

        expect(isAnalyticsEnabled()).toBe(true);
        expect(logSpy).not.toHaveBeenCalledWith(
          "[analytics:track]",
          expect.anything(),
        );
      },
    );
  });

  describe("stored consent with full storage (writes throw, reads work)", () => {
    it("AnalyticsProvider keeps a stored decline and stays blocked", () => {
      const declined = storeThenFill(false);
      const { result } = renderHook(() => useAnalytics(), {
        wrapper: ({ children }: { children: ReactNode }) => (
          <AnalyticsProvider config={baseConfig}>{children}</AnalyticsProvider>
        ),
      });

      expect(result.current.hasResponded).toBe(true);
      expect(result.current.consent).toEqual(declined);
      expect(isAnalyticsEnabled()).toBe(false);
    });

    it("useConsent keeps a stored accept", () => {
      const accepted = storeThenFill(true);
      const { result } = renderHook(() => useConsent());

      expect(result.current.hasResponded).toBe(true);
      expect(result.current.consent).toEqual(accepted);
    });
  });

  describe("useConsent without a provider", () => {
    it("acceptAll does not start tracking", () => {
      const { result } = renderHook(() => useConsent());
      act(() => {
        result.current.acceptAll();
      });

      expect(result.current.consent?.analytics).toBe(true);
      expect(isAnalyticsEnabled()).toBe(false);
    });

    it("keeps the choice for this page only when storage is unavailable", () => {
      const setItemSpy = vi
        .spyOn(Storage.prototype, "setItem")
        .mockImplementation(() => {
          throw new Error("SecurityError");
        });
      const first = renderHook(() => useConsent());
      act(() => {
        first.result.current.acceptAll();
      });
      expect(first.result.current.hasResponded).toBe(true);
      first.unmount();
      setItemSpy.mockRestore();

      const second = renderHook(() => useConsent());
      expect(second.result.current.hasResponded).toBe(false);
      expect(second.result.current.consent).toBe(null);
    });
  });

  describe("useAnalytics error handling", () => {
    it("throws when used outside provider", () => {
      const consoleSpy = vi.spyOn(console, "error").mockReturnValue();

      expect(() => {
        renderHook(() => useAnalytics());
      }).toThrow("useAnalytics must be used within an AnalyticsProvider");

      consoleSpy.mockRestore();
    });
  });
});

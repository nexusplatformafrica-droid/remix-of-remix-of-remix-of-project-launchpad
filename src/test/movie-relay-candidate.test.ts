import { afterEach, describe, expect, it, vi } from "vitest";

const { getMovieRelay } = vi.hoisted(() => ({ getMovieRelay: vi.fn() }));

vi.mock("@/lib/movie-relay", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/movie-relay")>();
  return { ...actual, getMovieRelay };
});

describe("candidate movie relay checks", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("uses the entered relay for catalog requests instead of the saved relay", async () => {
    // The dashboard test runs on the server, where browser globals are absent.
    vi.stubGlobal("window", undefined);
    vi.stubGlobal("document", undefined);
    vi.resetModules();
    const { webRequest } = await import("@/lib/moviebox");
    getMovieRelay.mockResolvedValue("https://old-relay.example.com");
    const requests: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      requests.push(String(input));
      return new Response(JSON.stringify({ code: 0, data: { subjectList: [] } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }));

    await webRequest(
      "GET",
      "/subject/trending?page=0&perPage=18",
      undefined,
      undefined,
      undefined,
      "https://candidate-relay.example.com",
    );

    expect(requests.length).toBeGreaterThan(0);
    expect(requests.every((url) => url.startsWith("https://candidate-relay.example.com/"))).toBe(true);
    expect(getMovieRelay).not.toHaveBeenCalled();
  });
});

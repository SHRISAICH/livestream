import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";

describe("API client", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", { getItem: () => null });
    vi.restoreAllMocks();
  });
  it("adds the JWT to protected requests", async () => {
    vi.stubGlobal("localStorage", { getItem: () => "signed-token" });
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ id: "me" })));
    vi.stubGlobal("fetch", fetchMock);
    await expect(api("/me")).resolves.toEqual({ id: "me" });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/me",
      expect.objectContaining({
        headers: { Authorization: "Bearer signed-token" },
      }),
    );
  });
  it("reports server validation errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({ error: "Invalid input" }),
      }),
    );
    await expect(
      api("/creator/streams", { method: "POST", body: JSON.stringify({}) }),
    ).rejects.toThrow("Invalid input");
  });
  it("accepts an empty successful response from mutation endpoints", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 200 })),
    );
    await expect(
      api("/notifications/note/read", { method: "POST" }),
    ).resolves.toBeUndefined();
  });
});

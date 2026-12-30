import { beforeEach, describe, expect, it, vi } from "vitest"
import { cacheClear } from "@/lib/cache"

vi.mock("@/lib/safe-remote-fetch", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/lib/safe-remote-fetch")>()
  return { ...mod, resolveAndCheckBlocked: vi.fn(async () => false), safeFetchRemote: vi.fn() }
})

import { safeFetchRemote } from "@/lib/safe-remote-fetch"
import { fetchAddonCatalogPage } from "@/lib/stremio-addon-server"

const MANIFEST = "https://addon.example.com/manifest.json"

/** 45 series whose episode lists bring the page to about `bytes`. */
function page(bytes: number): Response {
  const filler = "x".repeat(Math.floor(bytes / 45))
  const metas = Array.from({ length: 45 }, (_, i) => ({ id: `tt${1000 + i}`, type: "series", name: `Show ${i}`, videos: [{ overview: filler }] }))
  return new Response(JSON.stringify({ metas }), { headers: { "content-type": "application/json" } })
}

const load = () => fetchAddonCatalogPage(MANIFEST, "series", "anilist.trending", {}, null, "ns")

describe("addon catalog page size", () => {
  beforeEach(() => cacheClear())

  it("accepts a page of episode-heavy series over 1 MB", async () => {
    vi.mocked(safeFetchRemote).mockResolvedValue(page(1.5 * 1024 * 1024))
    const res = await load()
    expect(res.error).toBeUndefined()
    expect(res.items).toHaveLength(45)
  })

  it("still refuses a page over 4 MB", async () => {
    vi.mocked(safeFetchRemote).mockResolvedValue(page(4.5 * 1024 * 1024))
    expect(await load()).toEqual({ items: [], error: "too_large" })
  })
})

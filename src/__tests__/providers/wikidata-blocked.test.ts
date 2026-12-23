import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fetchAllWikidata, __resetCircuitBreaker, __resetWikidataNegativeForTest } from "@/lib/awards"
import { resolveEphemeralPolicy } from "@/app/api/poster/[type]/[id]/freshness"

describe("Wikidata SPARQL hard block (HTTP 403)", () => {
  beforeEach(() => {
    __resetCircuitBreaker()
    __resetWikidataNegativeForTest()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    __resetCircuitBreaker()
    __resetWikidataNegativeForTest()
  })

  it("asks once, never retries, and stays silent for hours before one trial", async () => {
    const fetchMock = vi.fn(async () => new Response("blocked", { status: 403 }))
    vi.stubGlobal("fetch", fetchMock)
    expect((await fetchAllWikidata(990001, "movie")).degraded).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await fetchAllWikidata(990002, "movie")
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const now = Date.now()
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(now + 5 * 60 * 60 * 1000)
    await fetchAllWikidata(990003, "movie")
    expect(fetchMock).toHaveBeenCalledTimes(1)
    vi.setSystemTime(now + 6 * 60 * 60 * 1000 + 60_000)
    await fetchAllWikidata(990004, "movie")
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("drops requests that were queued when the block was detected", async () => {
    const fetchMock = vi.fn(async () => new Response("blocked", { status: 403 }))
    vi.stubGlobal("fetch", fetchMock)
    await Promise.all(Array.from({ length: 10 }, (_, i) => fetchAllWikidata(991000 + i, "movie")))
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(2)
  })
})

describe("PICTORIUM_WIKIDATA_DEGRADED_FULL_TTL", () => {
  afterEach(() => vi.unstubAllEnvs())

  const policy = (degraded: boolean, immutablePoster = false) =>
    resolveEphemeralPolicy({
      mediaType: "movie", tmdbId: 1, mapping: null, sd: {}, canonicalLang: "fr", demoSamples: false, hardenedParams: new URLSearchParams(),
      badgeQuality: false, ageBadge: false, preRelease: false, badgesEnabled: true, rankingEnabled: true,
      liveQualityResult: { status: "resolved" }, ageCert: { ok: true, label: null },
      wikidataResult: { awards: [], nominations: [], studios: [], director: null, degraded },
      wikidataRaceTimedOut: false, effectiveCustomUrl: null, originalBase: null,
      disabledContentTags: [], sashOrder: [], tmdbKeywords: [], queryExtra: null, aggregated: null,
      preJw: null, preDigital: null, preReleaseDetected: false, finalRank: null, animeRankResult: null,
      imdbTop250: false, dynamicTtlSec: 86_400, immutablePoster, t: (k: string) => k,
    } as unknown as Parameters<typeof resolveEphemeralPolicy>[0],
    { originCountries: [] } as unknown as Parameters<typeof resolveEphemeralPolicy>[1])

  it("keeps the 120s TTL by default", () => {
    expect(policy(true).effectiveTtlSec).toBe(120)
  })
  it("keeps the normal TTL when enabled, but never immutable", () => {
    vi.stubEnv("PICTORIUM_WIKIDATA_DEGRADED_FULL_TTL", "1")
    expect(policy(true).effectiveTtlSec).toBe(86_400)
    expect(policy(true, true).effectiveImmutable).toBe(false)
    expect(policy(false, true).effectiveImmutable).toBe(true)
  })
})

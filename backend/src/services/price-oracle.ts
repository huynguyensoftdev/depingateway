const JUPITER_PRICE_API = 'https://api.jup.ag/price/v2'

const TOKEN_MINTS: Record<string, string> = {
  ACU: 'EJBZ6ixBPsk33cHTKZzLeEx2uCakvoPYgNhLhCBu6PjK',
  GRASS: '5gxKJdbN6kYVchNtL9uJ5SdcwhnS1LkYkLaWKnKo5ood',
  FIL: '',        // Filecoin is not an SPL token
}

const HARDCODED_FALLBACKS: Record<string, number> = {
  FIL: 4.50,
}

let lastFetch = 0
let cachedPrices: Record<string, number> = {}
const CACHE_TTL = 5 * 60 * 1000

export async function getTokenPrice(tokenSymbol: string): Promise<number> {
  const mint = TOKEN_MINTS[tokenSymbol]
  if (!mint) return HARDCODED_FALLBACKS[tokenSymbol] || 0.01

  if (Date.now() - lastFetch > CACHE_TTL) {
    await refreshPrices()
  }

  return cachedPrices[tokenSymbol] || HARDCODED_FALLBACKS[tokenSymbol] || 0.01
}

async function refreshPrices(): Promise<void> {
  const mints = Object.values(TOKEN_MINTS).filter(Boolean).join(',')
  if (!mints) return

  try {
    const res = await fetch(`${JUPITER_PRICE_API}?ids=${mints}`, {
      signal: AbortSignal.timeout(10000),
    })
    if (!res.ok) {
      console.warn(`[PriceOracle] Jupiter API returned ${res.status}, using cached/hardcoded prices`)
      return
    }
    const data: any = await res.json()
    const symbolToMint = Object.fromEntries(
      Object.entries(TOKEN_MINTS).map(([sym, m]) => [m, sym])
    )

    for (const [mint, info] of Object.entries(data.data || {})) {
      const sym = symbolToMint[mint]
      if (sym) {
        cachedPrices[sym] = parseFloat((info as any).price) || HARDCODED_FALLBACKS[sym] || 0.01
      }
    }
    lastFetch = Date.now()
    console.log(`[PriceOracle] Updated prices: ${JSON.stringify(cachedPrices)}`)
  } catch (err) {
    console.warn(`[PriceOracle] Fetch error: ${(err as Error).message}, using cached/hardcoded`)
  }
}

export async function getAllPrices(): Promise<Record<string, number>> {
  const symbols = [...Object.keys(TOKEN_MINTS), ...Object.keys(HARDCODED_FALLBACKS)]
  const prices: Record<string, number> = {}
  for (const sym of symbols) {
    prices[sym] = await getTokenPrice(sym)
  }
  return prices
}

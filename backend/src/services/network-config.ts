import { PrismaClient, NetworkType } from '@prisma/client'

export interface NetworkConfigData {
  apiKey: string
  apiSecret: string
  endpoint: string
  settings: Record<string, any>
  isActive: boolean
}

const prisma = new PrismaClient()

class NetworkConfigService {
  private cache = new Map<string, NetworkConfigData>()
  private loaded = false

  async loadAll(): Promise<void> {
    try {
      const configs = await prisma.networkConfig.findMany()
      for (const c of configs) {
        this.cache.set(c.network, {
          apiKey: c.apiKey || '',
          apiSecret: c.apiSecret || '',
          endpoint: c.endpoint || '',
          settings: (c.settings as Record<string, any>) || {},
          isActive: c.isActive,
        })
      }
      console.log(`[NetworkConfig] Loaded ${configs.length} network configs from DB`)
    } catch (err) {
      console.warn(`[NetworkConfig] DB not available, using env fallback: ${(err as Error).message}`)
    }
    this.loaded = true
  }

  async getConfig(network: string): Promise<NetworkConfigData> {
    if (!this.loaded) await this.loadAll()
    const cached = this.cache.get(network)
    if (cached) return cached
    return {
      apiKey: this.getEnvFallback(network, 'apiKey'),
      apiSecret: this.getEnvFallback(network, 'apiSecret'),
      endpoint: this.getEnvFallback(network, 'endpoint'),
      settings: {},
      isActive: true,
    }
  }

  async updateConfig(network: string, data: Partial<NetworkConfigData>): Promise<NetworkConfigData> {
    const existing = await prisma.networkConfig.findUnique({ where: { network: network as NetworkType } })
    if (existing) {
      await prisma.networkConfig.update({
        where: { network: network as NetworkType },
        data: {
          ...(data.apiKey !== undefined && { apiKey: data.apiKey }),
          ...(data.apiSecret !== undefined && { apiSecret: data.apiSecret }),
          ...(data.endpoint !== undefined && { endpoint: data.endpoint }),
          ...(data.settings !== undefined && { settings: data.settings }),
          ...(data.isActive !== undefined && { isActive: data.isActive }),
        },
      })
    } else {
      await prisma.networkConfig.create({
        data: {
          network: network as NetworkType,
          apiKey: data.apiKey || '',
          apiSecret: data.apiSecret || '',
          endpoint: data.endpoint || '',
          settings: data.settings || {},
          isActive: data.isActive ?? true,
        },
      })
    }
    // Refresh cache
    const updated = await prisma.networkConfig.findUnique({ where: { network: network as NetworkType } })
    const result: NetworkConfigData = {
      apiKey: updated?.apiKey || '',
      apiSecret: updated?.apiSecret || '',
      endpoint: updated?.endpoint || '',
      settings: (updated?.settings as Record<string, any>) || {},
      isActive: updated?.isActive ?? true,
    }
    this.cache.set(network, result)
    return result
  }

  async getAllConfigs(): Promise<Array<{ network: string } & NetworkConfigData>> {
    if (!this.loaded) await this.loadAll()
    const configs = await prisma.networkConfig.findMany()
    const all: string[] = ['ACURAST', 'GRASS', 'FILECOIN', 'RENDER']
    return all.map(n => {
      const db = configs.find(c => c.network === n)
      return {
        network: n,
        apiKey: db?.apiKey || this.getEnvFallback(n, 'apiKey'),
        apiSecret: db?.apiSecret || this.getEnvFallback(n, 'apiSecret'),
        endpoint: db?.endpoint || this.getEnvFallback(n, 'endpoint'),
        settings: (db?.settings as Record<string, any>) || {},
        isActive: db?.isActive ?? true,
      }
    })
  }

  private getEnvFallback(network: string, field: string): string {
    const envMap: Record<string, Record<string, string>> = {
      ACURAST: { endpoint: 'https://api.mainnet-beta.solana.com' },
      GRASS: { apiKey: process.env.GRASS_API_TOKEN || '' },
    }
    return envMap[network]?.[field] || ''
  }
}

export const networkConfigService = new NetworkConfigService()

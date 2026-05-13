import { PrismaClient } from '@prisma/client'
import { GenericDePINAdapter } from '../adapters/generic.adapter'
import { getAllAdapters, getAdapter, registerCustomAdapter, unregisterCustomAdapter } from '../adapters'
import { networkConfigService } from './network-config'

const prisma = new PrismaClient()

class CustomNetworkManager {
  private loaded = false

  async loadAll(): Promise<void> {
    const customNetworks = await prisma.customNetwork.findMany({ where: { isActive: true } })
    for (const net of customNetworks) {
      await this.register(net)
    }
    this.loaded = true
    console.log(`[CustomNetwork] Loaded ${customNetworks.length} custom networks`)
  }

  async register(net: any): Promise<GenericDePINAdapter> {
    const existing = findCustomAdapter(net.name)
    if (existing) return existing

    const adapter = new GenericDePINAdapter(net.id, net.name, net.tokenSymbol, {
      endpoint: net.endpoint || '',
      earningsEndpoint: net.earningsEndpoint || '',
      earningsMethod: net.earningsMethod || 'GET',
      earningsHeaders: net.earningsHeaders || {},
      earningsResponsePath: net.earningsResponsePath || '',
      earningsRequestBody: net.earningsRequestBody || null,
      conversionRate: net.conversionRate || 0.05,
    })

    // Apply network-level config (API keys etc.)
    const netConfig = await networkConfigService.getConfig(net.name)
    adapter.configure(netConfig)

    registerCustomAdapter(net.name, adapter)
    console.log(`[CustomNetwork] Registered: ${net.name} (${net.tokenSymbol})`)
    return adapter
  }

  async unregister(name: string): Promise<void> {
    unregisterCustomAdapter(name)
    console.log(`[CustomNetwork] Unregistered: ${name}`)
  }

  async refresh(name: string): Promise<void> {
    const net = await prisma.customNetwork.findUnique({ where: { name } })
    if (net && net.isActive) {
      await this.unregister(name)
      await this.register(net)
    } else {
      await this.unregister(name)
    }
  }

  async refreshAll(): Promise<void> {
    // Re-register all from DB
    const seen = new Set<string>()
    const customNetworks = await prisma.customNetwork.findMany()
    for (const net of customNetworks) {
      seen.add(net.name)
      if (net.isActive) {
        // Remove and re-register
        unregisterCustomAdapter(net.name)
        await this.register(net)
      } else {
        unregisterCustomAdapter(net.name)
      }
    }
    // Remove any stale in-memory adapters for deleted networks
    const allAdapters = getAllAdapters()
    for (const a of allAdapters) {
      if (a instanceof GenericDePINAdapter && !seen.has(a.networkName)) {
        unregisterCustomAdapter(a.networkName)
      }
    }
    console.log(`[CustomNetwork] Refreshed all custom networks`)
  }

  async getAll(): Promise<any[]> {
    return prisma.customNetwork.findMany({ orderBy: { createdAt: 'desc' } })
  }

  async getByName(name: string): Promise<any | null> {
    return prisma.customNetwork.findUnique({ where: { name } })
  }

  async create(data: any): Promise<any> {
    const net = await prisma.customNetwork.create({ data })
    if (net.isActive) {
      await this.register(net)
    }
    return net
  }

  async update(name: string, data: any): Promise<any> {
    const net = await prisma.customNetwork.update({ where: { name }, data })
    await this.refresh(name)
    return net
  }

  async remove(name: string): Promise<void> {
    await prisma.customNetwork.delete({ where: { name } })
    await this.unregister(name)
  }
}

export const customNetworkManager = new CustomNetworkManager()

// Helper to find custom adapter by name
function findCustomAdapter(name: string): GenericDePINAdapter | null {
  const adapters = getAllAdapters()
  for (const a of adapters) {
    if (a instanceof GenericDePINAdapter && a.networkName === name) {
      return a
    }
  }
  return null
}

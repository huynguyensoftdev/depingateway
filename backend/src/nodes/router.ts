import { HardwareSpec, NetworkType } from '../types'
import { getAllAdapters } from '../adapters'
import { BaseDePINAdapter } from '../adapters/base.adapter'
import { GenericDePINAdapter } from '../adapters/generic.adapter'
import { PrismaClient } from '@prisma/client'
import { config } from '../config'

const prisma = new PrismaClient()

interface ResourceRequirement {
  cpu: number
  ram: number
  storage: number
}

const builtinResourceMap: Record<string, ResourceRequirement> = {
  [NetworkType.ACURAST]: { cpu: 1, ram: 0.5, storage: 0 },
  [NetworkType.GRASS]: { cpu: 0.1, ram: 0.2, storage: 0 },
  [NetworkType.FILECOIN]: { cpu: 0.2, ram: 0.5, storage: 20 },
  [NetworkType.RENDER]: { cpu: 0.5, ram: 1, storage: 2 },
}

let customResourceCache: Record<string, ResourceRequirement> | null = null

async function getResourceReqs(adapter: BaseDePINAdapter): Promise<ResourceRequirement | null> {
  // Built-in networks
  const builtin = builtinResourceMap[adapter.networkType]
  if (builtin) return builtin

  // Custom networks — load from DB
  if (adapter instanceof GenericDePINAdapter) {
    try {
      const net = await prisma.customNetwork.findUnique({ where: { name: adapter.networkName } })
      if (net) {
        return { cpu: net.resourceCPU, ram: net.resourceRAM, storage: net.resourceStorage }
      }
    } catch { /* ignore */ }
  }

  return null
}

export class SmartRouter {
  async selectNetworks(spec: HardwareSpec): Promise<BaseDePINAdapter[]> {
    const adapters = getAllAdapters()
    const compatible = adapters.filter((a) => a.isCompatible(spec))
    const selected: BaseDePINAdapter[] = []

    let usedCpu = 0
    let usedRam = 0
    let usedStorage = 0

    const maxUsage = config.resourceLimits.maxUsage
    const availableCpu = spec.cpuCores * maxUsage
    const availableRam = spec.ramGB * maxUsage
    const availableStorage = spec.storageGB * maxUsage

    for (const adapter of compatible) {
      const req = await getResourceReqs(adapter)
      if (!req) continue

      const cpuOk = usedCpu + req.cpu <= availableCpu
      const ramOk = usedRam + req.ram <= availableRam
      const storageOk = usedStorage + req.storage <= availableStorage

      if (cpuOk && ramOk && storageOk) {
        selected.push(adapter)
        usedCpu += req.cpu
        usedRam += req.ram
        usedStorage += req.storage
      }
    }

    return selected
  }

  async estimateTotalEarnings(spec: HardwareSpec): Promise<{
    networks: Array<{ name: string; symbol: string; monthly: number }>
    totalMonthly: number
  }> {
    const adapters = await this.selectNetworks(spec)
    const networks = await Promise.all(
      adapters.map(async (a) => ({
        name: a.networkName,
        symbol: a.tokenSymbol,
        monthly: await a.estimateMonthlyEarnings(spec),
      }))
    )
    const totalMonthly = networks.reduce((sum, n) => sum + n.monthly, 0)
    return { networks, totalMonthly }
  }
}

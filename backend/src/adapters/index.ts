import { BaseDePINAdapter } from './base.adapter'
import { AcurastAdapter } from './acurast.adapter'
import { GrassAdapter } from './grass.adapter'
import { FilecoinAdapter } from './filecoin.adapter'
import { NetworkType } from '../types'
import { networkConfigService } from '../services/network-config'

const adapterRegistry = new Map<string, BaseDePINAdapter>()

export async function registerAdapters(): Promise<void> {
  await networkConfigService.loadAll()

  const adapters = [
    new AcurastAdapter(),
    new GrassAdapter(),
    new FilecoinAdapter(),
  ]

  for (const adapter of adapters) {
    const cfg = await networkConfigService.getConfig(adapter.networkType)
    adapter.configure(cfg)
    adapterRegistry.set(adapter.networkType, adapter)
  }

  console.log(`[Adapters] Registered ${adapters.length} DePIN adapters:`)
  for (const a of adapters) {
    const cfg = await networkConfigService.getConfig(a.networkType)
    console.log(`  - ${a.networkName} (${a.tokenSymbol}) | active=${cfg.isActive} | apiKey=${cfg.apiKey ? 'yes' : 'no'} | endpoint=${cfg.endpoint || 'default'}`)
  }
}

export function getAdapter(network: NetworkType | string): BaseDePINAdapter {
  const adapter = adapterRegistry.get(network)
  if (!adapter) {
    throw new Error(`No adapter registered for network: ${network}`)
  }
  return adapter
}

export function getAllAdapters(): BaseDePINAdapter[] {
  return Array.from(adapterRegistry.values())
}

export function registerCustomAdapter(name: string, adapter: BaseDePINAdapter): void {
  adapterRegistry.set(name, adapter)
}

export function unregisterCustomAdapter(name: string): void {
  if (adapterRegistry.has(name)) {
    adapterRegistry.delete(name)
    console.log(`[Adapters] Unregistered: ${name}`)
  }
}

export { BaseDePINAdapter }

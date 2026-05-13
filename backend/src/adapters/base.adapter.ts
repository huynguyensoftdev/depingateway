import { HardwareSpec, NodeEarnings, NodeStatus, NetworkType } from '../types'

export interface AdapterConfig {
  apiKey?: string
  apiSecret?: string
  endpoint?: string
  settings?: Record<string, any>
  isActive?: boolean
}

export abstract class BaseDePINAdapter {
  abstract readonly networkName: string
  abstract readonly tokenSymbol: string
  abstract readonly networkType: NetworkType

  protected config: AdapterConfig = {}

  configure(config: AdapterConfig): void {
    this.config = config
    console.log(`[${this.networkName}] Configured: ${config.apiKey ? 'API key set' : 'no API key'}, endpoint=${config.endpoint || 'default'}`)
  }

  abstract isCompatible(spec: HardwareSpec): boolean
  abstract registerNode(deviceId: string, spec: HardwareSpec): Promise<string>
  abstract startWorker(nodeId: string): Promise<void>
  abstract stopWorker(nodeId: string): Promise<void>
  abstract getEarnings(nodeId: string, since: Date): Promise<NodeEarnings>
  abstract withdrawToGateway(nodeId: string, wallet: string): Promise<string>
  abstract getStatus(nodeId: string): Promise<NodeStatus>
  abstract estimateMonthlyEarnings(spec: HardwareSpec): Promise<number>
}

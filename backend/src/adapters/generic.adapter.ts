import { BaseDePINAdapter } from './base.adapter'
import { HardwareSpec, NodeEarnings, NodeStatus, NetworkType } from '../types'

interface GenericNodeConfig {
  userId: string
  isActive: boolean
}

export class GenericDePINAdapter extends BaseDePINAdapter {
  readonly networkName: string
  readonly tokenSymbol: string
  readonly networkType = NetworkType.CUSTOM

  private nodes = new Map<string, GenericNodeConfig>()
  private customConfig: {
    endpoint: string
    earningsEndpoint: string
    earningsMethod: string
    earningsHeaders: Record<string, string>
    earningsResponsePath: string
    earningsRequestBody: any
    conversionRate: number
  }

  private readonly networkDbId: string

  constructor(networkDbId: string, name: string, tokenSymbol: string, config: any) {
    super()
    this.networkDbId = networkDbId
    this.networkName = name
    this.tokenSymbol = tokenSymbol
    this.customConfig = {
      endpoint: config.endpoint || '',
      earningsEndpoint: config.earningsEndpoint || '',
      earningsMethod: config.earningsMethod || 'GET',
      earningsHeaders: (config.earningsHeaders as Record<string, string>) || {},
      earningsResponsePath: config.earningsResponsePath || '',
      earningsRequestBody: config.earningsRequestBody || null,
      conversionRate: config.conversionRate || 0.05,
    }
  }

  // Unique type discriminator for this custom network
  get networkTypeId(): string {
    return `CUSTOM:${this.networkDbId}`
  }

  isCompatible(spec: HardwareSpec): boolean {
    return spec.networkType === 'wifi' || spec.networkType === '5g'
  }

  async registerNode(deviceId: string, _spec: HardwareSpec): Promise<string> {
    const nodeId = `custom-${this.networkDbId}-${deviceId}-${Date.now()}`
    this.nodes.set(nodeId, { userId: deviceId, isActive: true })
    return nodeId
  }

  async startWorker(nodeId: string): Promise<void> {
    const node = this.nodes.get(nodeId)
    if (!node) throw new Error(`${this.networkName} node ${nodeId} not found`)
    node.isActive = true
    console.log(`[${this.networkName}] Worker started for ${nodeId}`)
  }

  async stopWorker(nodeId: string): Promise<void> {
    const node = this.nodes.get(nodeId)
    if (node) node.isActive = false
  }

  async getEarnings(nodeId: string, since: Date): Promise<NodeEarnings> {
    const { earningsEndpoint, earningsMethod, earningsHeaders, earningsResponsePath, earningsRequestBody, conversionRate } = this.customConfig

    // Try real API call if configured
    if (this.config.apiKey && earningsEndpoint) {
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          ...earningsHeaders,
        }
        // Replace {{apiKey}} and {{apiSecret}} templates
        for (const [k, v] of Object.entries(headers)) {
          headers[k] = v.replace(/\{\{apiKey\}\}/g, this.config.apiKey || '')
            .replace(/\{\{apiSecret\}\}/g, this.config.apiSecret || '')
            .replace(/\{\{endpoint\}\}/g, this.config.endpoint || '')
        }

        const url = earningsEndpoint.replace(/\{\{endpoint\}\}/g, this.config.endpoint || '')
        const body = earningsRequestBody
          ? JSON.stringify(earningsRequestBody).replace(/\{\{apiKey\}\}/g, this.config.apiKey || '')
          : undefined

        const res = await fetch(url, {
          method: earningsMethod || 'GET',
          headers,
          body: body || undefined,
          signal: AbortSignal.timeout(15000),
        })

        if (res.ok) {
          const data: any = await res.json()
          let tokenAmount = 0

          // Parse earnings response using dot-notation path
          if (earningsResponsePath) {
            const parts = earningsResponsePath.split('.')
            let val: any = data
            for (const p of parts) {
              if (val && typeof val === 'object') val = val[p]
              else { val = 0; break }
            }
            tokenAmount = parseFloat(String(val || '0'))
          } else if (typeof data === 'number') {
            tokenAmount = data
          }

          if (tokenAmount > 0) {
            return {
              nodeId,
              network: NetworkType.CUSTOM,
              tokenSymbol: this.tokenSymbol,
              tokenAmount,
              usdcAmount: tokenAmount * conversionRate,
              period: since,
            }
          }
        }
      } catch (err) {
        console.warn(`[${this.networkName}] Earnings API error: ${(err as Error).message}, using fallback`)
      }
    }

    return {
      nodeId,
      network: NetworkType.CUSTOM,
      tokenSymbol: this.tokenSymbol,
      tokenAmount: 0,
      usdcAmount: 0,
      period: since,
    }
  }

  async withdrawToGateway(nodeId: string, wallet: string): Promise<string> {
    const txHash = `custom-${this.networkDbId}-${Date.now()}`
    console.log(`[${this.networkName}] Withdraw to ${wallet}: ${txHash}`)
    return txHash
  }

  async getStatus(nodeId: string): Promise<NodeStatus> {
    const { endpoint, apiKey } = this.config
    let isOnline = false
    if (endpoint) {
      try {
        const res = await fetch(endpoint, {
          signal: AbortSignal.timeout(5000),
          headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
        })
        isOnline = res.ok
      } catch {
        isOnline = false
      }
    }
    return {
      nodeId,
      isOnline: endpoint ? isOnline : true,
      lastHeartbeat: new Date(),
      uptimePercentage: isOnline ? 95 : 0,
    }
  }

  async estimateMonthlyEarnings(_spec: HardwareSpec): Promise<number> {
    return this.config.apiKey ? 5 : 0
  }

  updateConfig(config: any): void {
    this.configure(config)
    if (config.earningsEndpoint) this.customConfig.earningsEndpoint = config.earningsEndpoint
    if (config.earningsMethod) this.customConfig.earningsMethod = config.earningsMethod
    if (config.earningsHeaders) this.customConfig.earningsHeaders = config.earningsHeaders as Record<string, string>
    if (config.earningsResponsePath) this.customConfig.earningsResponsePath = config.earningsResponsePath
    if (config.earningsRequestBody) this.customConfig.earningsRequestBody = config.earningsRequestBody
    if (config.conversionRate) this.customConfig.conversionRate = config.conversionRate
    if (config.endpoint) this.customConfig.endpoint = config.endpoint
  }
}

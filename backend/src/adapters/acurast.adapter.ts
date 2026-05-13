import { BaseDePINAdapter, AdapterConfig } from './base.adapter'
import { HardwareSpec, NodeEarnings, NodeStatus, NetworkType } from '../types'
import { Connection, PublicKey } from '@solana/web3.js'
import { TOKEN_PROGRAM_ID } from '@solana/spl-token'

const ACU_MINT = 'EJBZ6ixBPsk33cHTKZzLeEx2uCakvoPYgNhLhCBu6PjK'
const DEFAULT_RPC = 'https://api.mainnet-beta.solana.com'

export class AcurastAdapter extends BaseDePINAdapter {
  readonly networkName = 'Acurast'
  readonly tokenSymbol = 'ACU'
  readonly networkType = NetworkType.ACURAST

  private connection: Connection
  private systemWallet = ''
  private lastKnownAcu = 0
  private collectedThisCycle = false

  constructor() {
    super()
    this.connection = new Connection(DEFAULT_RPC, 'confirmed')
  }

  configure(config: AdapterConfig): void {
    super.configure(config)
    const rpc = config.endpoint || DEFAULT_RPC
    this.connection = new Connection(rpc, 'confirmed')
    this.systemWallet = config.apiKey || ''
    console.log(`[Acurast] RPC: ${rpc} | systemWallet: ${this.systemWallet || 'NOT SET'}`)
  }

  isCompatible(spec: HardwareSpec): boolean {
    if (spec.platform === 'android' && spec.cpuCores >= 4 && spec.ramGB >= 2) return true
    if (spec.platform === 'ios' && spec.cpuCores >= 2 && spec.ramGB >= 2) return true
    return false
  }

  async registerNode(deviceId: string, _spec: HardwareSpec): Promise<string> {
    const nodeId = `acurast-${deviceId}-${Date.now()}`
    console.log(`[Acurast] Registered ${nodeId} | systemWallet check: ${this.systemWallet ? 'configured' : 'missing'}`)
    return nodeId
  }

  async startWorker(nodeId: string): Promise<void> {
    if (!this.systemWallet) {
      throw new Error(`Acurast: chưa cấu hình ví nhận ACU (API Key). Vào Admin > Network Settings để thiết lập.`)
    }

    try {
      const pubkey = new PublicKey(this.systemWallet)
      const balance = await this.connection.getBalance(pubkey)
      console.log(`[Acurast] Worker started for ${nodeId} | systemWallet=${this.systemWallet} | balance=${balance} SOL`)
    } catch (err) {
      const rpc = this.config.endpoint || DEFAULT_RPC
      throw new Error(`Acurast: không thể kết nối RPC (${rpc}): ${err}`)
    }
  }

  async stopWorker(_nodeId: string): Promise<void> {}

  async getEarnings(_nodeId: string, since: Date): Promise<NodeEarnings> {
    if (!this.systemWallet) {
      return { nodeId: '', network: NetworkType.ACURAST, tokenSymbol: 'ACU', tokenAmount: 0, usdcAmount: 0, period: since }
    }

    try {
      const walletPubkey = new PublicKey(this.systemWallet)
      const tokenAccounts = await this.connection.getParsedTokenAccountsByOwner(walletPubkey, {
        programId: TOKEN_PROGRAM_ID,
      })

      const acuAccount = tokenAccounts.value.find(
        (acc) => acc.account.data.parsed.info.mint === ACU_MINT
      )

      if (acuAccount) {
        const currentAcu = Number(acuAccount.account.data.parsed.info.tokenAmount.amount) /
          Math.pow(10, acuAccount.account.data.parsed.info.tokenAmount.decimals)

        const newAcu = this.collectedThisCycle ? 0 : Math.max(0, currentAcu - this.lastKnownAcu)
        if (newAcu > 0) {
          this.lastKnownAcu = currentAcu
          this.collectedThisCycle = true
          return {
            nodeId: '',
            network: NetworkType.ACURAST,
            tokenSymbol: 'ACU',
            tokenAmount: newAcu,
            usdcAmount: 0,
            period: since,
          }
        }
      }
    } catch (err) {
      console.error(`[Acurast] RPC error:`, err)
    }

    return { nodeId: '', network: NetworkType.ACURAST, tokenSymbol: 'ACU', tokenAmount: 0, usdcAmount: 0, period: since }
  }

  resetCollectionCycle(): void {
    this.collectedThisCycle = false
  }

  async withdrawToGateway(_nodeId: string, wallet: string): Promise<string> {
    this.systemWallet = wallet
    console.log(`[Acurast] Updated systemWallet: ${wallet}`)
    return `acu-gateway-${Date.now()}`
  }

  async getStatus(_nodeId: string): Promise<NodeStatus> {
    if (!this.systemWallet) {
      return { nodeId: '', isOnline: false, lastHeartbeat: new Date(), uptimePercentage: 0, currentTask: 'need_system_wallet' }
    }

    try {
      const pubkey = new PublicKey(this.systemWallet)
      await this.connection.getBalance(pubkey)
      return { nodeId: '', isOnline: true, lastHeartbeat: new Date(), uptimePercentage: 98.5, currentTask: 'idle' }
    } catch {
      return { nodeId: '', isOnline: false, lastHeartbeat: new Date(), uptimePercentage: 0, currentTask: 'rpc_error' }
    }
  }

  async estimateMonthlyEarnings(spec: HardwareSpec): Promise<number> {
    return spec.ramGB >= 4 ? 12 : 6
  }
}

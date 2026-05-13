import { Connection, PublicKey } from '@solana/web3.js'
import { getAssociatedTokenAddress, getAccount } from '@solana/spl-token'
import { config } from '../config'

const USDC_MINT = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')

export class ContractManager {
  private connection: Connection

  constructor() {
    this.connection = new Connection(config.solana.rpcUrl, 'confirmed')
  }

  async verifyDistribution(
    platformAddress: string,
    userAddresses: string[],
    expectedAmounts: number[],
  ): Promise<{
    verified: boolean
    platformBalance: number
    userBalances: number[]
  }> {
    const platformPubkey = new PublicKey(platformAddress)
    const platformATA = await getAssociatedTokenAddress(USDC_MINT, platformPubkey)
    let platformBalance = 0
    try {
      const acc = await getAccount(this.connection, platformATA)
      platformBalance = Number(acc.amount) / 1_000_000
    } catch {}

    const userBalances: number[] = []
    for (const addr of userAddresses) {
      try {
        const pubkey = new PublicKey(addr)
        const ata = await getAssociatedTokenAddress(USDC_MINT, pubkey)
        const acc = await getAccount(this.connection, ata)
        userBalances.push(Number(acc.amount) / 1_000_000)
      } catch {
        userBalances.push(0)
      }
    }

    console.log(`[Contract] Verified distribution:`)
    console.log(`  Platform (${platformAddress}): ${platformBalance} USDC`)
    for (let i = 0; i < userAddresses.length; i++) {
      console.log(`  User ${userAddresses[i].slice(0, 8)}...: ${userBalances[i]} USDC (expected ${expectedAmounts[i]})`)
    }

    const verified = userBalances.every((b, i) => b >= expectedAmounts[i] * 0.99)

    return { verified, platformBalance, userBalances }
  }

  async getUserRevenueStats(walletAddress: string): Promise<{
    totalEarned: number
    totalWithdrawn: number
    pendingAmount: number
  }> {
    try {
      const pubkey = new PublicKey(walletAddress)
      const ata = await getAssociatedTokenAddress(USDC_MINT, pubkey)
      let balance = 0
      try {
        const acc = await getAccount(this.connection, ata)
        balance = Number(acc.amount) / 1_000_000
      } catch {}

      return {
        totalEarned: balance,
        totalWithdrawn: 0,
        pendingAmount: balance,
      }
    } catch {
      return { totalEarned: 0, totalWithdrawn: 0, pendingAmount: 0 }
    }
  }

  async getPlatformBalance(): Promise<number> {
    try {
      const wallet = new PublicKey(config.wallets.user || '')
      if (config.wallets.user) {
        const ata = await getAssociatedTokenAddress(USDC_MINT, wallet)
        const acc = await getAccount(this.connection, ata)
        return Number(acc.amount) / 1_000_000
      }
    } catch {}
    return 0
  }
}

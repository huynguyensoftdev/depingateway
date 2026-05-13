import { Connection, PublicKey, Keypair, LAMPORTS_PER_SOL, Transaction, SystemProgram, sendAndConfirmTransaction } from '@solana/web3.js'
import { getAssociatedTokenAddress, getAccount, TOKEN_PROGRAM_ID, createTransferInstruction, createAssociatedTokenAccountInstruction } from '@solana/spl-token'
import { config } from '../config'

const USDC_MINT = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')

export class WalletManager {
  private connection: Connection
  private hotWallet: Keypair
  private coldWallet: Keypair

  constructor() {
    this.connection = new Connection(config.solana.rpcUrl, 'confirmed')

    if (config.solana.privateKey) {
      const secretKey = Uint8Array.from(JSON.parse(config.solana.privateKey))
      this.coldWallet = Keypair.fromSecretKey(secretKey)
    } else {
      this.coldWallet = Keypair.generate()
      console.warn('[Wallet] ⚠️ No SOLANA_PRIVATE_KEY in env — generated random cold wallet for development')
      console.warn(`[Wallet] Cold wallet: ${this.coldWallet.publicKey.toBase58()}`)
      console.warn(`[Wallet] Fund it with SOL + USDC for the system to work!`)
    }

    if (config.solana.hotWalletPrivateKey) {
      const hotSecret = Uint8Array.from(JSON.parse(config.solana.hotWalletPrivateKey))
      this.hotWallet = Keypair.fromSecretKey(hotSecret)
    } else {
      this.hotWallet = Keypair.generate()
      console.warn('[Wallet] ⚠️ No HOT_WALLET_PRIVATE_KEY in env — generated random hot wallet')
      console.warn(`[Wallet] Hot wallet: ${this.hotWallet.publicKey.toBase58()}`)
    }
  }

  initialize(): void {
    console.log(`[Wallet] Cold wallet: ${this.coldWallet.publicKey.toBase58()}`)
    console.log(`[Wallet] Hot wallet: ${this.hotWallet.publicKey.toBase58()}`)
  }

  getColdWallet(): Keypair { return this.coldWallet }
  getHotWallet(): Keypair { return this.hotWallet }

  getColdWalletAddress(): string { return this.coldWallet.publicKey.toBase58() }
  getHotWalletAddress(): string { return this.hotWallet.publicKey.toBase58() }

  generateUserWallet(): { publicKey: string; privateKey: string } {
    const wallet = Keypair.generate()
    return {
      publicKey: wallet.publicKey.toBase58(),
      privateKey: JSON.stringify(Array.from(wallet.secretKey)),
    }
  }

  async getSolBalance(address: PublicKey): Promise<number> {
    try {
      return await this.connection.getBalance(address) / LAMPORTS_PER_SOL
    } catch {
      return 0
    }
  }

  async getUsdcBalance(address: PublicKey): Promise<number> {
    try {
      const ata = await getAssociatedTokenAddress(USDC_MINT, address)
      const acc = await getAccount(this.connection, ata)
      return Number(acc.amount) / 1_000_000
    } catch {
      return 0
    }
  }

  async sendFromColdToHot(amountSOL: number): Promise<string> {
    const coldBalance = await this.getSolBalance(this.coldWallet.publicKey)
    if (coldBalance < amountSOL + 0.001) {
      throw new Error(`Cold wallet SOL insufficient: ${coldBalance} SOL, need ${amountSOL + 0.001} SOL`)
    }

    const tx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: this.coldWallet.publicKey,
        toPubkey: this.hotWallet.publicKey,
        lamports: amountSOL * LAMPORTS_PER_SOL,
      })
    )

    const signature = await sendAndConfirmTransaction(this.connection, tx, [this.coldWallet], {
      commitment: 'confirmed',
    })
    console.log(`[Wallet] Cold→Hot: ${amountSOL} SOL (tx: ${signature})`)
    return signature
  }

  async transferFromColdToHotIfNeeded(): Promise<boolean> {
    try {
      const balance = await this.getSolBalance(this.hotWallet.publicKey)
      if (balance < config.hotWallet.minBalanceSOL) {
        console.log(`[Wallet] Hot wallet low (${balance} SOL), refilling ${config.hotWallet.refillAmountSOL} SOL from cold...`)
        await this.sendFromColdToHot(config.hotWallet.refillAmountSOL)
        return true
      }
      return false
    } catch (err) {
      console.error('[Wallet] Hot wallet refill error:', err)
      return false
    }
  }

  async ensureHotWalletHasUsdcAta(): Promise<PublicKey> {
    const hotATA = await getAssociatedTokenAddress(USDC_MINT, this.hotWallet.publicKey)
    try {
      await getAccount(this.connection, hotATA)
    } catch {
      const ix = createAssociatedTokenAccountInstruction(
        this.hotWallet.publicKey,
        hotATA,
        this.hotWallet.publicKey,
        USDC_MINT,
      )
      const tx = new Transaction().add(ix)
      const sig = await sendAndConfirmTransaction(this.connection, tx, [this.hotWallet], { commitment: 'confirmed' })
      console.log(`[Wallet] Created USDC ATA for hot wallet (tx: ${sig})`)
    }
    return hotATA
  }

  async sendUSDC(toAddress: string, amount: number): Promise<string> {
    const hotSolBalance = await this.getSolBalance(this.hotWallet.publicKey)
    if (hotSolBalance < 0.001) {
      throw new Error(`Hot wallet SOL balance too low (${hotSolBalance} SOL). Fund the hot wallet first.`)
    }

    const hotATA = await this.ensureHotWalletHasUsdcAta()
    const hotUsdcBalance = await this.getUsdcBalance(this.hotWallet.publicKey)
    if (hotUsdcBalance < amount) {
      throw new Error(`Hot wallet USDC insufficient: ${hotUsdcBalance} USDC, need ${amount} USDC`)
    }

    const recipient = new PublicKey(toAddress)
    let recipientATA = await getAssociatedTokenAddress(USDC_MINT, recipient)

    try {
      await getAccount(this.connection, recipientATA)
    } catch {
      const ix = createAssociatedTokenAccountInstruction(
        this.hotWallet.publicKey,
        recipientATA,
        recipient,
        USDC_MINT,
      )
      const tx = new Transaction().add(ix)
      await sendAndConfirmTransaction(this.connection, tx, [this.hotWallet], { commitment: 'confirmed' })
    }

    const tx = new Transaction().add(
      createTransferInstruction(
        hotATA,
        recipientATA,
        this.hotWallet.publicKey,
        BigInt(Math.floor(amount * 1_000_000)),
      )
    )

    const signature = await sendAndConfirmTransaction(this.connection, tx, [this.hotWallet], {
      commitment: 'confirmed',
    })
    console.log(`[Wallet] ✅ Sent ${amount} USDC → ${toAddress} (tx: ${signature})`)
    return signature
  }

  getConnection(): Connection {
    return this.connection
  }

  async getAllTokenBalances(walletAddress: string): Promise<Array<{ mint: string; symbol: string; amount: number }>> {
    const pubkey = new PublicKey(walletAddress)
    const accounts = await this.connection.getParsedTokenAccountsByOwner(pubkey, {
      programId: TOKEN_PROGRAM_ID,
    })
    return accounts.value.map((acc) => {
      const parsed = acc.account.data.parsed.info
      return {
        mint: parsed.mint,
        symbol: this.guessTokenSymbol(parsed.mint),
        amount: Number(parsed.tokenAmount.amount) / Math.pow(10, parsed.tokenAmount.decimals),
      }
    })
  }

  private guessTokenSymbol(mint: string): string {
    const knownMints: Record<string, string> = {
      'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v': 'USDC',
      'EJBZ6ixBPsk33cHTKZzLeEx2uCakvoPYgNhLhCBu6PjK': 'ACU',
      '5gxKJdbN6kYVchNtL9uJ5SdcwhnS1LkYkLaWKnKo5ood': 'GRASS',
    }
    return knownMints[mint] || 'UNKNOWN'
  }
}

import path from 'path'
import fs from 'fs'
import cors from 'cors'
import express from 'express'
import { PrismaClient } from '@prisma/client'
import { registerAdapters } from './adapters'
import { WalletManager } from './blockchain'
import { Scheduler } from './scheduler'
import { customNetworkManager } from './services/custom-network-manager'
import { RevenueDistributor } from './revenue'
import { setDistributor } from './app-context'
import { devicesRouter, earningsRouter, withdrawRouter } from './api'
import authRouter from './api/auth'
import adminRouter from './api/admin'
import { config } from './config'

const app = express()
const prisma = new PrismaClient()
let server: ReturnType<typeof app.listen> | null = null
let scheduler: Scheduler | null = null

app.use(cors())
app.use(express.json())
app.use(express.static(path.join(__dirname, '../public')))

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
  })
})

app.use('/api/auth', authRouter)
app.use('/api/devices', devicesRouter)
app.use('/api/earnings', earningsRouter)
app.use('/api/withdraw', withdrawRouter)
app.use('/api/admin', adminRouter)

app.get('/admin', (_req, res) => {
  let html = fs.readFileSync(path.join(__dirname, '../public/admin.html'), 'utf-8')
  const clientId = (config as any).googleClientId || ''
  html = html.replace('</head>', `<script>window.__GOOGLE_CLIENT_ID__=${JSON.stringify(clientId)}</script></head>`)
  res.type('html').send(html)
})

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'))
})

async function main(): Promise<void> {
  try {
    await prisma.$connect()
    console.log('[DB] Connected to PostgreSQL')

    await registerAdapters()
    await customNetworkManager.loadAll()

    const walletManager = new WalletManager()
    walletManager.initialize()
    console.log(`[Wallet] Cold wallet: ${walletManager.getColdWalletAddress()}`)
    console.log(`[Wallet] Hot wallet: ${walletManager.getHotWalletAddress()}`)

    const distributor = new RevenueDistributor(walletManager)
    setDistributor(distributor)

    const { ContractManager } = await import('./blockchain')
    const contractManager = new ContractManager()
    try {
      const platformBalance = await contractManager.getPlatformBalance()
      console.log(`[Contract] Platform USDC balance: ${platformBalance}`)
    } catch (err) {
      console.warn('[Contract] Could not fetch platform balance:', (err as Error).message)
    }

    scheduler = new Scheduler(walletManager, distributor)
    scheduler.start()

    server = app.listen(config.port, () => {
      console.log(`[Server] DePIN Gateway running on port ${config.port}`)
      console.log(`[Server] Environment: ${config.nodeEnv}`)
    })
  } catch (err) {
    console.error('[Server] Fatal error:', err)
    process.exit(1)
  }
}

async function shutdown(signal: string): Promise<void> {
  console.log(`[Server] Received ${signal}. Shutting down gracefully...`)
  if (scheduler) scheduler.stop()
  if (server) server.close()
  await prisma.$disconnect()
  console.log('[Server] Goodbye')
  process.exit(0)
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))

main()

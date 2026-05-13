import { Router, Request, Response } from 'express'
import { PrismaClient } from '@prisma/client'
import { FraudDetector } from '../fraud/detector'
import { requireAdmin } from '../middleware/auth'
import { WalletManager } from '../blockchain'
import { networkConfigService } from '../services/network-config'
import { customNetworkManager } from '../services/custom-network-manager'
import { GenericDePINAdapter } from '../adapters/generic.adapter'
import { getAdapter, getAllAdapters } from '../adapters'
import { z } from 'zod'

const router = Router()
const prisma = new PrismaClient()
const fraudDetector = new FraudDetector()
const walletManager = new WalletManager()

router.use(requireAdmin)

// Initialize wallet on first request (lazy)
let walletInitialized = false
function ensureWallet(): void {
  if (!walletInitialized) {
    walletManager.initialize()
    walletInitialized = true
  }
}

router.get('/check', (_req: Request, res: Response) => {
  res.json({ admin: (_req as any).admin })
})

router.get('/fraud/check', async (_req: Request, res: Response) => {
  try {
    const alerts = await fraudDetector.runAllChecks()
    res.json({ alerts, count: alerts.length })
  } catch (err) {
    console.error('[Admin] Fraud check error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.get('/users', async (_req: Request, res: Response) => {
  try {
    const users = await prisma.user.findMany({
      include: {
        _count: { select: { devices: true, earnings: true, withdrawals: true } },
      },
      orderBy: { createdAt: 'desc' },
    })
    res.json(users)
  } catch (err) {
    console.error('[Admin] Users error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.get('/devices', async (_req: Request, res: Response) => {
  try {
    const devices = await prisma.device.findMany({
      include: {
        user: { select: { id: true, email: true, walletAddress: true } },
        _count: { select: { earnings: true } },
        assignments: { select: { network: true, nodeId: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
    })
    res.json(devices)
  } catch (err) {
    console.error('[Admin] Devices error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.get('/summary', async (_req: Request, res: Response) => {
  try {
    const [userCount, deviceCount, onlineCount, totalEarnings, totalWithdrawn, pendingPayouts] = await Promise.all([
      prisma.user.count(),
      prisma.device.count(),
      prisma.device.count({ where: { status: 'ONLINE' } }),
      prisma.earning.aggregate({ _sum: { usdcAmount: true } }),
      prisma.withdrawal.aggregate({ _sum: { usdcAmount: true } }),
      prisma.earning.aggregate({
        where: { status: 'CONVERTED' },
        _sum: { userShare: true, platformShare: true },
      }),
    ])

    res.json({
      users: userCount,
      devices: deviceCount,
      devicesOnline: onlineCount,
      totalEarningsUSD: totalEarnings._sum.usdcAmount ?? 0,
      totalWithdrawnUSD: totalWithdrawn._sum.usdcAmount ?? 0,
      pendingPayout: {
        userShare: pendingPayouts._sum.userShare ?? 0,
        platformShare: pendingPayouts._sum.platformShare ?? 0,
      },
    })
  } catch (err) {
    console.error('[Admin] Summary error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.get('/revenue', async (_req: Request, res: Response) => {
  try {
    const earnings = await prisma.earning.findMany({
      orderBy: { period: 'desc' },
      take: 200,
    })

    const byNetwork: Record<string, number> = {}
    let totalUSD = 0
    for (const e of earnings) {
      totalUSD += e.usdcAmount
      const key = e.network
      byNetwork[key] = (byNetwork[key] || 0) + e.usdcAmount
    }

    const byDay: Record<string, number> = {}
    for (const e of earnings) {
      const day = e.period.toISOString().slice(0, 10)
      byDay[day] = (byDay[day] || 0) + e.usdcAmount
    }

    res.json({
      totalUSD,
      byNetwork,
      byDay,
      count: earnings.length,
    })
  } catch (err) {
    console.error('[Admin] Revenue error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.get('/withdrawals', async (_req: Request, res: Response) => {
  try {
    const withdrawals = await prisma.withdrawal.findMany({
      include: { user: { select: { email: true, walletAddress: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    })
    res.json(withdrawals)
  } catch (err) {
    console.error('[Admin] Withdrawals error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.post('/users/:userId/suspend', async (req: Request, res: Response) => {
  try {
    const userId = req.params.userId as string
    const user = await prisma.user.findUnique({ where: { id: userId } })
    if (!user) {
      res.status(404).json({ error: 'User not found' })
      return
    }
    await prisma.device.updateMany({
      where: { userId },
      data: { status: 'SUSPENDED' },
    })
    res.json({ success: true, message: `User ${userId} suspended` })
  } catch (err) {
    console.error('[Admin] Suspend error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.post('/users/:userId/unsuspend', async (req: Request, res: Response) => {
  try {
    const userId = req.params.userId as string
    await prisma.device.updateMany({
      where: { userId },
      data: { status: 'ONLINE' },
    })
    res.json({ success: true, message: `User ${userId} unsuspended` })
  } catch (err) {
    console.error('[Admin] Unsuspend error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.get('/earnings/recent', async (_req: Request, res: Response) => {
  try {
    const earnings = await prisma.earning.findMany({
      include: {
        user: { select: { email: true, walletAddress: true } },
        device: { select: { deviceHash: true, platform: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    })
    // Include node IDs + wallet info
    const enriched = await Promise.all(earnings.map(async (e) => {
      const assignment = await prisma.networkAssignment.findFirst({
        where: { deviceId: e.deviceId, network: e.network as any },
        select: { nodeId: true },
      })
      const wallet = await prisma.networkWallet.findUnique({
        where: { network: e.network as string as any },
      }).catch(() => null)
      return {
        ...e,
        nodeId: assignment?.nodeId || null,
        receivingWallet: e.receivingWallet || wallet?.receivingAddress || null,
        coldWalletAddress: wallet?.coldWalletAddress || null,
      }
    }))
    res.json(enriched)
  } catch (err) {
    console.error('[Admin] Recent earnings error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.get('/blockchain', async (_req: Request, res: Response) => {
  try {
    ensureWallet()
    const hotAddress = walletManager.getHotWalletAddress()
    const coldAddress = walletManager.getColdWalletAddress()

    // Fetch balances
    let hotBalanceSOL = 0, coldBalanceSOL = 0
    let hotBalanceUSDC = 0, coldBalanceUSDC = 0
    try {
      const { PublicKey, LAMPORTS_PER_SOL } = await import('@solana/web3.js')
      const hotPubkey = new PublicKey(hotAddress)
      const coldPubkey = new PublicKey(coldAddress)
      const conn = walletManager.getConnection()
      hotBalanceSOL = await conn.getBalance(hotPubkey) / LAMPORTS_PER_SOL
      coldBalanceSOL = await conn.getBalance(coldPubkey) / LAMPORTS_PER_SOL
      const usdcMint = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')
      const { getAssociatedTokenAddress, getAccount } = await import('@solana/spl-token')
      try {
        const hotATA = await getAssociatedTokenAddress(usdcMint, hotPubkey)
        const hotAcc = await getAccount(conn, hotATA)
        hotBalanceUSDC = Number(hotAcc.amount) / 1_000_000
      } catch {}
      try {
        const coldATA = await getAssociatedTokenAddress(usdcMint, coldPubkey)
        const coldAcc = await getAccount(conn, coldATA)
        coldBalanceUSDC = Number(coldAcc.amount) / 1_000_000
      } catch {}
    } catch (e) {
      console.warn('[Admin] Could not fetch on-chain balances:', (e as Error).message)
    }

    // Recent withdrawals as transaction history
    const recentTxs = await prisma.withdrawal.findMany({
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: { user: { select: { email: true } } },
    })

    // Network summary
    const networkSummary = await prisma.earning.groupBy({
      by: ['network', 'tokenSymbol'],
      _sum: { tokenAmount: true, usdcAmount: true, userShare: true, platformShare: true },
      _count: true,
      orderBy: { network: 'asc' },
    })

    // Network wallets
    const networkWallets = await prisma.networkWallet.findMany()
    const walletMap = Object.fromEntries(networkWallets.map(w => [w.network, w]))

    res.json({
      wallets: {
        hot: { address: hotAddress, balanceSOL: hotBalanceSOL, balanceUSDC: hotBalanceUSDC },
        cold: { address: coldAddress, balanceSOL: coldBalanceSOL, balanceUSDC: coldBalanceUSDC },
        byNetwork: Object.fromEntries(
          networkWallets.map(w => [w.network, {
            receivingAddress: w.receivingAddress,
            coldWalletAddress: w.coldWalletAddress,
            chainType: w.chainType,
            isActive: w.isActive,
          }])
        ),
      },
      recentTransactions: recentTxs.map(tx => ({
        id: tx.id,
        type: 'WITHDRAWAL',
        amount: tx.usdcAmount,
        toAddress: tx.toAddress,
        txHash: tx.txHash,
        status: tx.status,
        userEmail: tx.user?.email || null,
        createdAt: tx.createdAt,
      })),
      networkSummary: networkSummary.map(n => ({
        network: n.network,
        tokenSymbol: n.tokenSymbol,
        totalTokens: n._sum.tokenAmount || 0,
        totalUSD: n._sum.usdcAmount || 0,
        userShare: n._sum.userShare || 0,
        platformShare: n._sum.platformShare || 0,
        count: n._count,
      })),
    })
  } catch (err) {
    console.error('[Admin] Blockchain info error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.get('/assignments', async (_req: Request, res: Response) => {
  try {
    const assignments = await prisma.networkAssignment.findMany({
      include: {
        device: { select: { deviceHash: true, platform: true, userId: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    })
    // Attach user email
    const userIds = [...new Set(assignments.map(a => a.device.userId))]
    const users = await prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, email: true },
    })
    const userMap = Object.fromEntries(users.map(u => [u.id, u.email]))
    const enriched = assignments.map(a => ({
      ...a,
      userEmail: userMap[a.device.userId] || null,
    }))
    res.json(enriched)
  } catch (err) {
    console.error('[Admin] Assignments error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

// ===== NETWORK CONFIG CRUD =====

const configUpdateSchema = z.object({
  apiKey: z.string().optional(),
  apiSecret: z.string().optional(),
  endpoint: z.string().optional(),
  settings: z.record(z.any()).optional(),
  isActive: z.boolean().optional(),
})

router.get('/network-config', async (_req: Request, res: Response) => {
  try {
    const configs = await networkConfigService.getAllConfigs()
    res.json(configs)
  } catch (err) {
    console.error('[Admin] Network config list error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.get('/network-config/:network', async (req: Request, res: Response) => {
  try {
    const network = String(req.params.network).toUpperCase()
    const config = await networkConfigService.getConfig(network)
    res.json({ network, ...config })
  } catch (err) {
    console.error('[Admin] Network config get error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.put('/network-config/:network', async (req: Request, res: Response) => {
  try {
    const network = String(req.params.network).toUpperCase()
    const body = configUpdateSchema.parse(req.body)
    const updated = await networkConfigService.updateConfig(network, body)
    res.json({ network, ...updated })
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation failed', details: err.errors })
    } else {
      console.error('[Admin] Network config update error:', err)
      res.status(500).json({ error: 'Internal server error' })
    }
  }
})

router.post('/network-config/:network/test', async (req: Request, res: Response) => {
  try {
    const network = String(req.params.network).toUpperCase()
    const config = await networkConfigService.getConfig(network)
    let success = false
    let message = ''

    // Test connection for each network type
    switch (network) {
      case 'ACURAST': {
        const { Connection, PublicKey } = await import('@solana/web3.js')
        const rpc = config.endpoint || 'https://api.mainnet-beta.solana.com'
        const conn = new Connection(rpc, 'confirmed')
        const version = await conn.getVersion()
        success = true
        message = `Solana RPC connected (version ${version['solana-core']})`
        break
      }
      case 'GRASS': {
        if (config.apiKey) {
          try {
            const res = await fetch('https://api.getgrass.io/api/v1/health', {
              headers: { Authorization: `Bearer ${config.apiKey}` },
              signal: AbortSignal.timeout(10000),
            })
            success = res.ok
            message = success ? 'Grass API connected' : `Grass API returned ${res.status}`
          } catch (e) {
            // Grass API known to be Cloudflare-blocked from server
            success = false
            message = `Grass API blocked by Cloudflare (requires proxy or companion app): ${(e as Error).message}`
          }
        } else {
          success = false
          message = 'Missing API key'
        }
        break
      }
      case 'NODEPAY': {
        success = false
        message = 'Nodepay adapter removed — company pivoted, no public API available'
        break
      }
      case 'FILECOIN': {
        const endpoint = config.endpoint || 'https://api.node.glif.io'
        try {
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'Filecoin.Version', params: [] }),
            signal: AbortSignal.timeout(10000),
          })
          const filecoinData: any = await res.json()
          success = !!filecoinData.result
          message = success ? `Filecoin node connected (version ${filecoinData.result?.Version || 'unknown'})` : `Filecoin RPC error: ${filecoinData.error?.message || res.status}`
        } catch (e) {
          success = false
          message = `Filecoin RPC error: ${(e as Error).message}`
        }
        break
      }
      case 'GAIA': {
        success = false
        message = 'GaiaNet adapter removed — no earnings API available (protocol-level earnings only)'
        break
      }
      case 'RENDER': {
        if (config.apiKey) {
          try {
            const res = await fetch('https://api.render.com/v1/health', {
              headers: { Authorization: `Bearer ${config.apiKey}` },
              signal: AbortSignal.timeout(10000),
            })
            success = res.ok
            message = success ? 'Render API connected' : `Render API returned ${res.status}`
          } catch (e) {
            success = false
            message = `Render API error: ${(e as Error).message}`
          }
        } else {
          success = false
          message = 'Render adapter chưa được implement đầy đủ. Vui lòng cấu hình API key và endpoint.'
        }
        break
      }
      default:
        success = false
        message = `Unknown network: ${network}`
    }

    res.json({ network, success, message, config: { ...config, apiKey: config.apiKey ? '***' : '', apiSecret: config.apiSecret ? '***' : '' } })
  } catch (err) {
    console.error('[Admin] Network config test error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

// ===== CUSTOM NETWORK CRUD =====

const customNetworkSchema = z.object({
  name: z.string().min(1),
  tokenSymbol: z.string().min(1).max(10),
  endpoint: z.string().optional().default(''),
  apiKey: z.string().optional().default(''),
  apiSecret: z.string().optional().default(''),
  earningsEndpoint: z.string().optional().default(''),
  earningsMethod: z.string().optional().default('GET'),
  earningsHeaders: z.record(z.any()).optional().default({}),
  earningsResponsePath: z.string().optional().default(''),
  earningsRequestBody: z.record(z.any()).optional().default({}),
  conversionRate: z.number().positive().optional().default(0.05),
  resourceCPU: z.number().min(0).optional().default(0.5),
  resourceRAM: z.number().min(0).optional().default(1),
  resourceStorage: z.number().min(0).optional().default(0),
  isActive: z.boolean().optional().default(true),
})

router.get('/custom-networks', async (_req: Request, res: Response) => {
  try {
    const networks = await customNetworkManager.getAll()
    res.json(networks)
  } catch (err) {
    console.error('[Admin] Custom networks list error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.post('/custom-networks', async (req: Request, res: Response) => {
  try {
    const body = customNetworkSchema.parse(req.body)
    const existing = await customNetworkManager.getByName(body.name)
    if (existing) {
      res.status(409).json({ error: `Network "${body.name}" already exists` })
      return
    }
    const net = await customNetworkManager.create(body)
    res.status(201).json(net)
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation failed', details: err.errors })
    } else {
      console.error('[Admin] Custom network create error:', err)
      res.status(500).json({ error: 'Internal server error' })
    }
  }
})

router.put('/custom-networks/:name', async (req: Request, res: Response) => {
  try {
    const name = String(req.params.name)
    const body = customNetworkSchema.partial().parse(req.body)
    const net = await customNetworkManager.update(name, body)
    res.json(net)
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation failed', details: err.errors })
    } else {
      console.error('[Admin] Custom network update error:', err)
      res.status(500).json({ error: 'Internal server error' })
    }
  }
})

router.delete('/custom-networks/:name', async (req: Request, res: Response) => {
  try {
    const name = String(req.params.name)
    await customNetworkManager.remove(name)
    res.json({ success: true })
  } catch (err) {
    console.error('[Admin] Custom network delete error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.post('/custom-networks/:name/test', async (req: Request, res: Response) => {
  try {
    const name = String(req.params.name)
    const net = await customNetworkManager.getByName(name)
    if (!net) { res.status(404).json({ error: 'Network not found' }); return }

    let success = false
    let message = ''

    if (net.earningsEndpoint) {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' }
        if (net.earningsHeaders) {
          const hdrs = net.earningsHeaders as Record<string, string>
          for (const [k, v] of Object.entries(hdrs)) {
            headers[k] = String(v).replace(/\{\{apiKey\}\}/g, net.apiKey || '')
          }
        }
        const url = String(net.earningsEndpoint).replace(/\{\{endpoint\}\}/g, net.endpoint || '')
        const res_fetch = await fetch(url, {
          method: net.earningsMethod || 'GET',
          headers,
          signal: AbortSignal.timeout(15000),
        })
        success = res_fetch.ok
        message = success ? `${net.name} API connected` : `${net.name} API returned ${res_fetch.status}`
        if (success) {
          const data: any = await res_fetch.json()
          message += `. Sample response: ${JSON.stringify(data).slice(0, 200)}`
        }
      } catch (e: any) {
        success = false
        message = `${net.name} API error: ${e.message}`
      }
    } else if (net.endpoint) {
      try {
        const res_fetch = await fetch(net.endpoint, { signal: AbortSignal.timeout(10000) })
        success = res_fetch.ok
        message = success ? `Endpoint reachable` : `Endpoint returned ${res_fetch.status}`
      } catch (e: any) {
        message = `Endpoint error: ${e.message}`
      }
    } else {
      message = 'No endpoint configured to test'
    }

    res.json({ name, success, message })
  } catch (err) {
    console.error('[Admin] Custom network test error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

// ===== NETWORK WALLETS =====

const networkWalletSchema = z.object({
  network: z.string().min(1),
  receivingAddress: z.string().optional().default(''),
  coldWalletAddress: z.string().optional().default(''),
  chainType: z.string().optional().default('solana'),
  privateKey: z.string().optional().default(''),
  isActive: z.boolean().optional().default(true),
})

router.get('/network-wallets', async (_req: Request, res: Response) => {
  try {
    const wallets = await prisma.networkWallet.findMany({ orderBy: { network: 'asc' } })
    // Return all built-in + custom networks, with DB values or defaults
    const allNetworks = [...new Set([
      'ACURAST', 'GRASS', 'FILECOIN', 'RENDER',
      ...(await prisma.customNetwork.findMany({ select: { name: true } })).map(n => n.name),
    ])]
    const result = allNetworks.map(network => {
      const db = wallets.find(w => w.network === network)
      return {
        id: db?.id || null,
        network,
        receivingAddress: db?.receivingAddress || '',
        coldWalletAddress: db?.coldWalletAddress || '',
        chainType: db?.chainType || 'solana',
        privateKey: db?.privateKey ? '***' : '',
        isActive: db?.isActive ?? true,
        createdAt: db?.createdAt || null,
      }
    })
    res.json(result)
  } catch (err) {
    console.error('[Admin] Network wallets error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.put('/network-wallets/:network', async (req: Request, res: Response) => {
  try {
    const network = String(req.params.network)
    const body = networkWalletSchema.partial().parse(req.body)
    const existing = await prisma.networkWallet.findUnique({ where: { network } })
    let wallet
    if (existing) {
      wallet = await prisma.networkWallet.update({
        where: { network },
        data: {
          ...(body.receivingAddress !== undefined && { receivingAddress: body.receivingAddress }),
          ...(body.coldWalletAddress !== undefined && { coldWalletAddress: body.coldWalletAddress }),
          ...(body.chainType !== undefined && { chainType: body.chainType }),
          ...(body.privateKey !== undefined && body.privateKey !== '***' && { privateKey: body.privateKey }),
          ...(body.isActive !== undefined && { isActive: body.isActive }),
        },
      })
    } else {
      wallet = await prisma.networkWallet.create({
        data: {
          network,
          receivingAddress: body.receivingAddress || '',
          coldWalletAddress: body.coldWalletAddress || '',
          chainType: body.chainType || 'solana',
          privateKey: body.privateKey || '',
          isActive: body.isActive ?? true,
        },
      })
    }
    res.json({
      ...wallet,
      privateKey: wallet.privateKey ? '***' : '',
    })
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation failed', details: err.errors })
    } else {
      console.error('[Admin] Network wallet update error:', err)
      res.status(500).json({ error: 'Internal server error' })
    }
  }
})

export default router

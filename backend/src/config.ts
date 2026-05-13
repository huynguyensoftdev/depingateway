import dotenv from 'dotenv'
dotenv.config()

export const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  database: {
    url: process.env.DATABASE_URL || 'postgresql://user:password@localhost:5432/depingateway?schema=public',
  },
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
  },
  solana: {
    rpcUrl: process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com',
    privateKey: process.env.SOLANA_PRIVATE_KEY || '',
    hotWalletPrivateKey: process.env.HOT_WALLET_PRIVATE_KEY || '',
  },
  revenue: {
    platformFee: parseFloat(process.env.PLATFORM_FEE || '0.30'),
    userShare: parseFloat(process.env.USER_SHARE || '0.70'),
    minWithdrawalUSD: parseFloat(process.env.MIN_WITHDRAWAL_USD || '1.0'),
    payoutSchedule: process.env.PAYOUT_SCHEDULE || '0 9 * * 1',
  },
  monitor: {
    healthCheckIntervalMinutes: parseInt(process.env.HEALTH_CHECK_INTERVAL_MIN || '5', 10),
    offlineThresholdMinutes: parseInt(process.env.OFFLINE_THRESHOLD_MIN || '10', 10),
    maxRestartRetries: parseInt(process.env.MAX_RESTART_RETRIES || '3', 10),
    restartBackoffMinutes: parseInt(process.env.RESTART_BACKOFF_MIN || '30', 10),
  },
  collector: {
    collectIntervalHours: parseInt(process.env.COLLECT_INTERVAL_HOURS || '6', 10),
  },
  fraud: {
    checkIntervalHours: parseInt(process.env.FRAUD_CHECK_INTERVAL_HOURS || '12', 10),
  },
  hotWallet: {
    refillIntervalHours: parseInt(process.env.HOT_WALLET_REFILL_HOURS || '6', 10),
    minBalanceSOL: parseFloat(process.env.HOT_WALLET_MIN_SOL || '0.01'),
    refillAmountSOL: parseFloat(process.env.HOT_WALLET_REFILL_SOL || '0.05'),
  },
  tokens: {
    grass: process.env.GRASS_API_TOKEN || '',
  },
  conversionRates: {
    ACU: parseFloat(process.env.RATE_ACU || '0.05'),
    GRASS: parseFloat(process.env.RATE_GRASS || '0.06'),
    FIL: parseFloat(process.env.RATE_FIL || '4.50'),
  },
  resourceLimits: {
    maxUsage: parseFloat(process.env.MAX_RESOURCE_USAGE || '0.70'),
  },
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  adminEmails: (process.env.ADMIN_EMAILS || 'admin@depingateway.com').split(',').map(e => e.trim()),
  wallets: {
    user: process.env.USER_WALLET || '',
  },
  revenueProgramId: process.env.REVENUE_PROGRAM_ID || '',
} as const

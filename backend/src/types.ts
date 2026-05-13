export enum NetworkType {
  ACURAST = 'ACURAST',
  GRASS = 'GRASS',
  FILECOIN = 'FILECOIN',
  RENDER = 'RENDER',
  NODEPAY = 'NODEPAY',
  GAIA = 'GAIA',
  CUSTOM = 'CUSTOM',
}

export enum DeviceStatus {
  ONLINE = 'ONLINE',
  OFFLINE = 'OFFLINE',
  SUSPENDED = 'SUSPENDED',
}

export enum AssignStatus {
  ACTIVE = 'ACTIVE',
  PAUSED = 'PAUSED',
  REMOVED = 'REMOVED',
}

export enum EarningStatus {
  PENDING = 'PENDING',
  CONVERTED = 'CONVERTED',
  DISTRIBUTED = 'DISTRIBUTED',
  FAILED = 'FAILED',
}

export enum WithdrawStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

export enum UserRole {
  USER = 'USER',
  ADMIN = 'ADMIN',
}

export interface HardwareSpec {
  platform: 'android' | 'ios' | 'web'
  cpuCores: number
  ramGB: number
  storageGB: number
  hasGPU: boolean
  gpuModel?: string
  networkType: 'wifi' | '4g' | '5g'
  batteryCapacity?: number
  deviceHash?: string
  userId?: string
}

export interface NodeEarnings {
  nodeId: string
  network: NetworkType
  tokenSymbol: string
  tokenAmount: number
  usdcAmount: number
  period: Date
}

export interface NodeStatus {
  nodeId: string
  isOnline: boolean
  lastHeartbeat: Date
  uptimePercentage: number
  currentTask?: string
}

export interface ResourceRequirement {
  cpu: number
  ram: number
  storage: number
}

export interface TokenBalance {
  mint: string
  symbol: string
  amount: number
  usdValue: number
}

# DePIN Gateway — Kiến trúc hệ thống

## 1. Tổng quan

**DePIN Gateway** là nền tảng trung gian kết nối thiết bị người dùng (điện thoại, laptop, server) với nhiều mạng DePIN (Decentralized Physical Infrastructure Network) khác nhau.

```
Người dùng (thiết bị) → DePIN Gateway → Các mạng DePIN (Acurast, Grass, Filecoin, ...)
                                       ← Reward (token) về ví hệ thống
                                       → Phân phối lại 70% cho user, giữ 30% phí
```

**Luồng cốt lõi:**
1. User đăng ký thiết bị → hệ thống chọn mạng DePIN phù hợp dựa trên cấu hình hardware
2. Hệ thống kết nối đến từng mạng DePIN qua adapter riêng (API/ RPC/ on-chain)
3. Reward từ các mạng DePIN trả về **ví hệ thống** (mỗi mạng một ví riêng)
4. Hệ thống thu thập earnings, chuyển đổi sang USD, chia 70% user / 30% platform
5. User rút tiền về ví cá nhân (USDC trên Solana)

---

## 2. Mỗi DePIN Network kết nối độc lập

Không phải tất cả đều qua Solana. Mỗi mạng có blockchain/API riêng:

| Network | Chain/Protocol | Token | Cách lấy earnings | Cấu hình cần |
|---------|---------------|-------|-------------------|--------------|
| **Acurast** | Solana | ACU | Query RPC Solana → số dư ACU trong ví hệ thống | API Key = địa chỉ ví Solana nhận ACU, Endpoint = RPC |
| **Grass** | Grass REST API | GRASS | `GET /api/v1/earnings` (Grass API) | API Key = Grass JWT token |
| **Nodepay** | Nodepay REST API | NPAY | `GET /api/v1/earnings` (Nodepay API) | API Key = Nodepay token |
| **Filecoin** | Filecoin (Lotus RPC) | FIL | `Filecoin.StateMinerPower` RPC → FIL computed from power | Endpoint = Lotus RPC (mặc định: `https://api.node.glif.io`) |
| **GaiaNet** | GaiaNet Node HTTP API | GAIA | `GET /v1/dashboard/stats` (GaiaNet node) | Endpoint = node address, API Key |
| **Custom** | User-defined | tuỳ chọn | GET/POST endpoint tuỳ chỉnh, parse JSON response | Endpoint, method, headers, response path |

---

## 3. Kiến trúc tổng thể

```
                     ┌──────────────────────┐
                     │    Express Server     │
                     │     (index.ts)        │
                     └──────┬───────────────┘
                            │
          ┌─────────────────┼──────────────────┬──────────────────┐
          ▼                 ▼                   ▼                  ▼
   ┌────────────┐   ┌──────────────┐   ┌────────────────┐   ┌──────────────┐
   │  API Routes │   │   Adapters   │   │    Revenue      │   │  Blockchain  │
   │            │   │  (mỗi mạng   │   │  Pipeline       │   │  (Solana)    │
   │ /api/auth  │   │   1 adapter) │   │                │   │              │
   │ /api/devices│   │              │   │ Collector      │   │ WalletManager│
   │ /api/earnings│  │ Acurast     │   │ Converter      │   │  Cold Wallet │
   │ /api/withdraw│  │ Grass       │   │ Distributor    │   │  Hot Wallet  │
   │ /api/admin  │   │ Nodepay     │   │                │   │  sendUSDC()  │
   └────────────┘   │ Filecoin     │   └────────────────┘   └──────────────┘
                    │ GaiaNet      │
                    │ Generic      │
                    └──────────────┘
                            │
          ┌─────────────────┼──────────────────┐
          ▼                 ▼                   ▼
   ┌──────────────┐   ┌──────────────┐   ┌──────────────┐
   │  Services    │   │  Scheduler   │   │  Database    │
   │              │   │  (cron)      │   │  (PostgreSQL)│
   │PriceOracle   │   │              │   │              │
   │NetworkConfig │   │ health-check │   │ users        │
   │FraudDetector │   │ revenue-coll │   │ devices      │
   │              │   │ payout       │   │ earnings     │
   └──────────────┘   │ withdrawals  │   │ withdrawals  │
                      │ refill       │   │ ...          │
                      │ fraud-check  │   └──────────────┘
                      └──────────────┘
```

---

## 4. Luồng hoạt động chi tiết

### 4.1 Đăng ký thiết bị → Gán mạng

```
User → POST /api/devices/register
  │
  ├─ Xác thực (requireAuth)
  ├─ Validate: deviceHash, platform, cpuCores, ramGB, storageGB, ...
  ├─ Kiểm tra fraud (deviceHash đã tồn tại?)
  ├─ NodeRegistry.registerDevice() → tạo Device record
  │
  ├─ SmartRouter.selectNetworks(spec):
  │   ├─ Lấy tất cả adapters
  │   ├─ Lọc: adapter.isCompatible(spec) (dựa trên CPU/RAM/storage/GPU/networkType)
  │   ├─ Kiểm tra tài nguyên: spec * 70% max usage
  │   │   Mỗi mạng yêu cầu tài nguyên khác nhau:
  │   │   ACURAST:  1 CPU, 0.5 GB RAM, 0 storage
  │   │   GRASS:    0.1 CPU, 0.2 GB RAM, 0 storage
  │   │   NODEPAY:  0.1 CPU, 0.1 GB RAM, 0 storage
  │   │   FILECOIN: 0.2 CPU, 0.5 GB RAM, 20 GB storage
  │   │   GAIA:     0.5 CPU, 1 GB RAM, 2 GB storage (cần GPU)
  │   │   RENDER:   0.5 CPU, 1 GB RAM, 2 GB storage (cần GPU)
  │   └─ Gán lần lượt đến khi hết tài nguyên
  │
  └─ Với mỗi adapter được chọn:
      ├─ adapter.registerNode(deviceId, spec) → nodeId
      ├─ adapter.startWorker(nodeId)
      │   └─ Nếu thiếu API key / endpoint → throw error → assignment PAUSED
      └─ Tạo NetworkAssignment { deviceId, network, nodeId, status: ACTIVE|PAUSED }
```

### 4.2 Thu thập doanh thu (Revenue Pipeline)

```
SCHEDULER: Mỗi 6 giờ (revenue-collect task)
  │
  ├─ RevenueCollector.collectAll()
  │   ├─ Reset cycle tracking cho adapter dùng chung ví (Acurast)
  │   ├─ Lấy tất cả NetworkAssignment ACTIVE
  │   ├─ Với mỗi assignment:
  │   │   ├─ adapter = getAdapter(network)
  │   │   ├─ earnings = adapter.getEarnings(nodeId, since=6h)
  │   │   │   └─ Mỗi adapter gọi API/ RPC riêng:
  │   │   │      Acurast  → Solana RPC: token accounts của ví hệ thống
  │   │   │      Grass    → Grass REST: GET /api/v1/earnings
  │   │   │      Nodepay  → Nodepay REST: GET /api/v1/earnings
  │   │   │      Filecoin → Lotus RPC: Filecoin.StateMinerPower
  │   │   │      GaiaNet  → GaiaNet Node: GET /v1/dashboard/stats
  │   │   ├─ Nếu tokenAmount > 0:
  │   │   │   └─ Tạo Earning record { status: PENDING, tokenAmount, tokenSymbol, ... }
  │   │   │      receivingWallet = NetworkWallet.receivingAddress (ví hệ thống cho mạng đó)
  │   │   └─ Nếu = 0: bỏ qua
  │
  └─ RevenueConverter.convertPendingEarnings()
      ├─ Lấy tất cả Earning PENDING
      ├─ Với mỗi earning:
      │   ├─ rate = PriceOracle.getPrice(tokenSymbol)
      │   │   └─ Jupiter API (Solana) → hardcoded fallback
      │   ├─ usdcAmount = tokenAmount * rate
      │   ├─ userShare = usdcAmount * 0.70 (user)
      │   ├─ platformShare = usdcAmount * 0.30 (platform)
      │   ├─ Update earning: CONVERTED
      │   └─ Nếu lỗi → FAILED
      └─ Tạo RevenueLog { totalUSD, userShare, platformShare, period }
```

### 4.3 Phân phối & Rút tiền

```
BATCH DISTRIBUTION (Scheduler: Thứ 2 hàng tuần 9AM)
  │
  └─ RevenueDistributor.distributeToUsers()
      ├─ WalletManager.transferFromColdToHotIfNeeded()
      │   └─ Nếu hot wallet < 0.01 SOL → chuyển 0.05 SOL từ cold → hot
      ├─ Gom CONVERTED earnings theo userId
      ├─ Với mỗi user:
      │   ├─ Bỏ qua nếu < $1.00
      │   ├─ user.walletAddress → ví nhận USDC
      │   ├─ WalletManager.sendUSDC(userWallet, amount)
      │   │   └─ Transfer SPL Token USDC (Solana) từ hot wallet → user
      │   ├─ Tạo Withdrawal { COMPLETED, txHash }
      │   └─ Mark earnings → DISTRIBUTED

USER RÚT TIỀN (Chủ động)
  │
  └─ POST /api/withdraw { userId, amount, toAddress? }
      ├─ Kiểm tra: amount >= $10, không có pending withdrawal
      ├─ RevenueDistributor.requestWithdraw(userId, amount, toAddress)
      │   ├─ Kiểm tra số dư khả dụng
      │   ├─ WalletManager.sendUSDC(toAddress, amount)
      │   ├─ Trừ dần từ earnings cũ nhất
      │   └─ Tạo Withdrawal record
      └─ Return { txHash, status }

SCHEDULER: Mỗi 30 phút
  └─ Xử lý các Withdrawal PENDING (gửi USDC, cập nhật status)
```

---

## 5. Wallet System

| Wallet | Nguồn | Mục đích |
|--------|-------|----------|
| **Cold Wallet** | `SOLANA_PRIVATE_KEY` (env) | Kho treasury, giữ USDC, refill hot wallet |
| **Hot Wallet** | `HOT_WALLET_PRIVATE_KEY` (env) | Gửi USDC hàng ngày cho user |

**Luồng quản lý:**
- Hot wallet tự động refill từ cold wallet khi SOL < 0.01 (mỗi 6h kiểm tra)
- USDC mint: `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`
- User nhận USDC qua Solana (không phải chain gốc của từng DePIN)

---

## 6. Database Models

| Model | Mục đích | Key fields |
|-------|----------|------------|
| **User** | Người dùng | walletAddress, googleId, email, role |
| **Device** | Thiết bị | deviceHash, platform, cpuCores, ramGB, storageGB, hasGPU, status |
| **NetworkAssignment** | Gán thiết bị vào mạng | deviceId, network, nodeId, status |
| **Earning** | Thu nhập từ DePIN | tokenSymbol, tokenAmount, usdcAmount, userShare, platformShare, receivingWallet, status |
| **NetworkWallet** | Ví hệ thống cho từng mạng | network, receivingAddress, coldWalletAddress, chainType |
| **Withdrawal** | Lịch sử rút tiền | usdcAmount, toAddress, txHash, status |
| **NetworkConfig** | Cấu hình từng mạng | apiKey, apiSecret, endpoint, settings, isActive |
| **RevenueLog** | Log doanh thu theo batch | totalUSD, userShare, platformShare, period |

---

## 7. Cấu hình Admin

### Mỗi mạng DePIN cần cấu hình riêng:

| Network | API Key | Endpoint | Settings | Ghi chú |
|---------|---------|----------|----------|---------|
| **ACURAST** | Địa chỉ ví Solana (hệ thống) | RPC URL (mặc định Solana mainnet) | - | Dùng API Key làm wallet address để query ACU balance |
| **GRASS** | JWT token từ Grass dashboard | `https://api.getgrass.io` | - | - |
| **NODEPAY** | Token từ Nodepay | `https://api.nodepay.ai` | - | - |
| **FILECOIN** | - | Lotus RPC (`https://api.node.glif.io`) | - | - |
| **GAIA** | API Key từ GaiaNet node | Node address | nodeAddress | Có thể có GPU-dependent earnings |
| **RENDER** | API Key | Endpoint | - | Chưa implement đầy đủ |

### Ví nhận reward:

Mỗi mạng DePIN trả reward về `NetworkWallet.receivingAddress` riêng:
- ACURAST → ví Solana chứa ACU token
- GRASS → ví Grass (có thể là Solana)
- NODEPAY → ví Nodepay
- FILECOIN → địa chỉ Filecoin
- GAIA → ví GAIA (có thể là Solana)

---

## 8. API Endpoints

### Public
| Method | Path | Auth | Mô tả |
|--------|------|------|-------|
| GET | `/api/auth/nonce/:wallet` | - | Lấy nonce để ký |
| POST | `/api/auth/verify` | - | Xác thực chữ ký |
| POST | `/api/auth/email` | - | Đăng nhập email |
| POST | `/api/auth/google` | - | Đăng nhập Google |
| POST | `/api/devices/register` | JWT | Đăng ký thiết bị |
| POST | `/api/devices/:id/heartbeat` | JWT | Heartbeat |
| GET | `/api/earnings/user/:id` | JWT | Thu nhập user |
| POST | `/api/withdraw` | JWT | Rút tiền |

### Admin
| Method | Path | Mô tả |
|--------|------|-------|
| GET | `/api/admin/summary` | Dashboard tổng quan |
| GET | `/api/admin/blockchain` | Thông tin ví + số dư |
| GET | `/api/admin/revenue` | Doanh thu theo mạng/ngày |
| GET | `/api/admin/network-config` | Cấu hình mạng DePIN |
| PUT | `/api/admin/network-config/:network` | Cập nhật cấu hình |
| GET | `/api/admin/network-wallets` | Ví nhận reward |
| PUT | `/api/admin/network-wallets/:network` | Cập nhật ví |
| GET | `/api/admin/users` | Danh sách user |
| GET | `/api/admin/devices` | Danh sách thiết bị |

---

## 9. Scheduler Tasks

| Task | Cron | Mô tả |
|------|------|-------|
| health-check | `*/5 * * * *` | Kiểm tra device online/offline, auto-restart worker |
| revenue-collect | `0 */6 * * *` | Thu thập earnings từ tất cả mạng + convert |
| payout | `0 9 * * 1` | Phân phối USDC hàng tuần |
| pending-withdrawals | `*/30 * * * *` | Xử lý yêu cầu rút tiền đang chờ |
| hot-wallet-refill | `0 */6 * * *` | Refill hot wallet từ cold wallet |
| fraud-detection | `0 */12 * * *` | Phát hiện gian lận |

---

## 10. Lưu ý quan trọng

1. **Reward DePIN → ví hệ thống**: Tất cả token từ các mạng DePIN trả về ví của hệ thống (cấu hình trong Network Wallet), không trả trực tiếp cho user.

2. **Multi-chain**: Mỗi mạng DePIN hoạt động độc lập trên blockchain/API riêng:
   - Acurast → Solana (ACU)
   - Grass → Grass REST API (GRASS → Solana)
   - Nodepay → Nodepay REST API (NPAY)
   - Filecoin → Filecoin Lotus RPC (FIL)
   - GaiaNet → GaiaNet Node HTTP (GAIA)

3. **Phân phối**: User chỉ nhận USDC trên Solana, không nhận token gốc của từng mạng.

4. **Acurast (differential tracking)**: Vì tất cả ACU vào cùng một ví hệ thống, adapter dùng cơ chế delta (`lastKnownAcu`) để chỉ ghi nhận ACU mới tăng, tránh đếm trùng qua nhiều device.

5. **Platform fee**: Mặc định 30%, config qua `PLATFORM_FEE` env.

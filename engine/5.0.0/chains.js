/**
 * Chain registry. Adding a chain here is the ONLY step needed: the web app, the collector
 * and the WordPress plugin all read this list.
 *
 * rpc       free public JSON-RPC endpoints, tried in order (failover)
 * blockscout  open explorer API that is reachable from a browser, when one exists
 * v4        Uniswap v4 PoolManager / PancakeSwap Infinity Vault (singletons that hold pool tokens)
 */
export const CHAINS = {
  solana: {
    name: 'Solana', short: 'SOL', native: 'SOL', color: '#9945FF', family: 'solana',
    gecko: 'solana', goplus: 'solana', coingecko: 'solana',
    rpc: ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'],
    explorer: { token: 'https://solscan.io/token/', address: 'https://solscan.io/account/', tx: 'https://solscan.io/tx/' },
    examples: [['DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', 'BONK'], ['EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', 'WIF'], ['JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', 'JUP']],
  },
  ethereum: {
    name: 'Ethereum', short: 'ETH', native: 'ETH', color: '#627EEA', family: 'evm', id: 1,
    gecko: 'eth', goplus: '1', honeypot: '1', coingecko: 'ethereum',
    rpc: ['https://ethereum-rpc.publicnode.com', 'https://1rpc.io/eth', 'https://rpc.mevblocker.io', 'https://eth-mainnet.public.blastapi.io'],
    blockscout: 'https://eth.blockscout.com',
    v4: ['0x000000000004444c5dc75cb358380d2e3de08a90'],
    explorer: { token: 'https://etherscan.io/token/', address: 'https://etherscan.io/address/', tx: 'https://etherscan.io/tx/' },
    examples: [['0x6982508145454Ce325dDbE47a25d4ec3d2311933', 'PEPE'], ['0x514910771AF9Ca656af840dff83E8264EcF986CA', 'LINK'], ['0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984', 'UNI']],
  },
  bsc: {
    name: 'BNB Chain', short: 'BNB', native: 'BNB', color: '#F0B90B', family: 'evm', id: 56,
    gecko: 'bsc', goplus: '56', honeypot: '56', coingecko: 'binance-smart-chain',
    rpc: ['https://bsc-rpc.publicnode.com', 'https://bsc-dataseed.bnbchain.org', 'https://bsc.drpc.org'],
    v4: ['0x28e2ea090877bf75740558f6bfb36a5ffee9e9df', '0x238a358808379702088667322f80ac48bad5e6c4'],
    explorer: { token: 'https://bscscan.com/token/', address: 'https://bscscan.com/address/', tx: 'https://bscscan.com/tx/' },
    examples: [['0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82', 'CAKE'], ['0xbA2aE424d960c26247Dd6c32edC70B295c744C43', 'DOGE']],
  },
  base: {
    name: 'Base', short: 'BASE', native: 'ETH', color: '#0052FF', family: 'evm', id: 8453,
    gecko: 'base', goplus: '8453', honeypot: '8453', coingecko: 'base',
    rpc: ['https://base-rpc.publicnode.com', 'https://mainnet.base.org', 'https://base.drpc.org'],
    v4: ['0x498581ff718922c3f8e6a244956af099b2652b2b'],
    explorer: { token: 'https://basescan.org/token/', address: 'https://basescan.org/address/', tx: 'https://basescan.org/tx/' },
    examples: [['0x532f27101965dd16442E59d40670FaF5eBB142E4', 'BRETT'], ['0x4ed4E862860beD51a9570b96d89aF5E1B0Efefed', 'DEGEN'], ['0x940181a94A35A4569E4529A3CDfB74e38FD98631', 'AERO']],
  },
  robinhood: {
    name: 'Robinhood Chain', short: 'RH', native: 'ETH', color: '#00C805', family: 'evm', id: 4663,
    gecko: 'robinhood', goplus: '4663', coingecko: 'robinhood',
    rpc: ['https://rpc.mainnet.chain.robinhood.com', 'https://robinhood-rpc.publicnode.com', 'https://robinhood.drpc.org'],
    v4: ['0x8366a39cc670b4001a1121b8f6a443a643e40951'],
    explorer: { token: 'https://robinhoodchain.blockscout.com/token/', address: 'https://robinhoodchain.blockscout.com/address/', tx: 'https://robinhoodchain.blockscout.com/tx/' },
    examples: [['0x008Df4b3E857D06c4603Aeb11F267ccD32ce2005', 'ROBINHOOD']],
  },
  arbitrum: {
    name: 'Arbitrum', short: 'ARB', native: 'ETH', color: '#28A0F0', family: 'evm', id: 42161,
    gecko: 'arbitrum', goplus: '42161', coingecko: 'arbitrum-one',
    rpc: ['https://arb1.arbitrum.io/rpc', 'https://arbitrum-one-rpc.publicnode.com'],
    v4: ['0x360e68faccca8ca495c1b759fd9eee466db9fb32'],
    explorer: { token: 'https://arbiscan.io/token/', address: 'https://arbiscan.io/address/', tx: 'https://arbiscan.io/tx/' },
    examples: [['0x912CE59144191C1204E64559FE8253a0e49E6548', 'ARB']],
  },
  polygon: {
    name: 'Polygon', short: 'POL', native: 'POL', color: '#8247E5', family: 'evm', id: 137,
    gecko: 'polygon_pos', goplus: '137', coingecko: 'polygon-pos',
    rpc: ['https://polygon-bor.publicnode.com', 'https://1rpc.io/matic'],
    v4: ['0x67366782805870060151383f4bbff9dab53e5cd6'],
    explorer: { token: 'https://polygonscan.com/token/', address: 'https://polygonscan.com/address/', tx: 'https://polygonscan.com/tx/' },
    examples: [['0xD6DF932A45C0f255f85145f286eA0b292B21C90B', 'AAVE']],
  },
  optimism: {
    name: 'Optimism', short: 'OP', native: 'ETH', color: '#FF0420', family: 'evm', id: 10,
    gecko: 'optimism', goplus: '10', coingecko: 'optimistic-ethereum',
    rpc: ['https://mainnet.optimism.io', 'https://optimism-rpc.publicnode.com'],
    blockscout: 'https://explorer.optimism.io',
    v4: ['0x9a13f98cb987694c9f086b1f5eb990eea8264ec3'],
    explorer: { token: 'https://optimistic.etherscan.io/token/', address: 'https://optimistic.etherscan.io/address/', tx: 'https://optimistic.etherscan.io/tx/' },
    examples: [['0x4200000000000000000000000000000000000042', 'OP']],
  },
  avalanche: {
    name: 'Avalanche', short: 'AVAX', native: 'AVAX', color: '#E84142', family: 'evm', id: 43114,
    gecko: 'avax', goplus: '43114', coingecko: 'avalanche',
    rpc: ['https://api.avax.network/ext/bc/C/rpc', 'https://avalanche-c-chain-rpc.publicnode.com'],
    v4: ['0x06380c0e0912312b5150364b9dc4542ba0dbbc85'],
    explorer: { token: 'https://snowtrace.io/token/', address: 'https://snowtrace.io/address/', tx: 'https://snowtrace.io/tx/' },
    examples: [['0x420FcA0121DC28039145009570975747295f2329', 'COQ']],
  },
};

export const isEvmAddress = (a) => /^0x[0-9a-fA-F]{40}$/.test(a || '');
export const isSolanaAddress = (a) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a || '');

/** Normalise what a user pasted (explorer URL, GeckoTerminal id, stray spaces) into an address. */
export function parseAddress(input) {
  const raw = String(input || '').trim();
  const evm = raw.match(/0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/);
  if (evm) return evm[0];
  const sol = raw.split(/[^1-9A-HJ-NP-Za-km-z]+/).filter(isSolanaAddress).pop();
  return sol || null;
}

const DEAD = new Set(['0x0000000000000000000000000000000000000000', '0x000000000000000000000000000000000000dead',
  '0x0000000000000000000000000000000000000001', '0xdead000000000000000042069420694206942069', '1nc1nerator11111111111111111111111111111111']);
export const isDead = (a) => DEAD.has(/^0x/i.test(a || '') ? a.toLowerCase() : a);

/**
 * Chain registry. Adding a chain here is the ONLY step needed: the web app, the collector
 * and the WordPress plugin all read this list.
 *
 * rpc       free public JSON-RPC endpoints, tried in order (failover)
 * blockscout  open explorer API that is reachable from a browser, when one exists
 * extra     scanned in full, but not followed by the creator collector and shown under "More chains"
 * v4        Uniswap v4 PoolManager / PancakeSwap Infinity Vault (singletons that hold pool tokens)
 */
export const CHAINS = {
  solana: {
    name: 'Solana', short: 'SOL', native: 'SOL', color: '#9945FF', family: 'solana',
    gecko: 'solana', goplus: 'solana', coingecko: 'solana',
    rpc: ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'],
    explorer: { token: 'https://solscan.io/token/', address: 'https://solscan.io/account/', tx: 'https://solscan.io/tx/' },
    examples: [['DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', 'BONK'], ['EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', 'WIF'], ['JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', 'JUP'], ['7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr', 'POPCAT'], ['MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5', 'MEW'], ['HeLp6NuQkmYB4pYWo2zYs22mESHXPQYzXbB8n4V98jwC', 'AI16Z'], ['Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', 'USDT']],
    buy: ['Jupiter', 'https://jup.ag/swap/SOL-'], bubblemaps: 'sol', dextools: 'solana',
  },
  ethereum: {
    name: 'Ethereum', short: 'ETH', native: 'ETH', color: '#627EEA', family: 'evm', id: 1,
    gecko: 'eth', goplus: '1', honeypot: '1', coingecko: 'ethereum',
    rpc: ['https://ethereum-rpc.publicnode.com', 'https://1rpc.io/eth', 'https://rpc.mevblocker.io', 'https://eth-mainnet.public.blastapi.io'],
    blockscout: 'https://eth.blockscout.com',
    v4: ['0x000000000004444c5dc75cb358380d2e3de08a90'],
    explorer: { token: 'https://etherscan.io/token/', address: 'https://etherscan.io/address/', tx: 'https://etherscan.io/tx/' },
    examples: [['0x6982508145454Ce325dDbE47a25d4ec3d2311933', 'PEPE'], ['0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE', 'SHIB'], ['0x514910771AF9Ca656af840dff83E8264EcF986CA', 'LINK'], ['0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984', 'UNI'], ['0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599', 'WBTC'], ['0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9', 'AAVE']],
    buy: ['Uniswap', 'https://app.uniswap.org/swap?chain=mainnet&outputCurrency='], bubblemaps: 'eth', dextools: 'ether',
  },
  bsc: {
    name: 'BNB Chain', short: 'BNB', native: 'BNB', color: '#F0B90B', family: 'evm', id: 56,
    gecko: 'bsc', goplus: '56', honeypot: '56', coingecko: 'binance-smart-chain',
    rpc: ['https://bsc-rpc.publicnode.com', 'https://bsc-dataseed.bnbchain.org', 'https://bsc.drpc.org'],
    v4: ['0x28e2ea090877bf75740558f6bfb36a5ffee9e9df', '0x238a358808379702088667322f80ac48bad5e6c4'],
    explorer: { token: 'https://bscscan.com/token/', address: 'https://bscscan.com/address/', tx: 'https://bscscan.com/tx/' },
    examples: [['0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82', 'CAKE'], ['0xbA2aE424d960c26247Dd6c32edC70B295c744C43', 'DOGE'], ['0x2170Ed0880ac9A755fd29B2688956BD959F933F8', 'ETH'], ['0x1D2F0da169ceB9fC7B3144828DB6eA67f8823b68', 'XRP'], ['0xB8c77482e45F1F44dE1745F52C74426C631bDD52', 'BNB'], ['0x1AF3F329e8BE154074D8769D1FFa4eE058B1DBc3', 'DAI']],
    buy: ['PancakeSwap', 'https://pancakeswap.finance/swap?outputCurrency='], bubblemaps: 'bsc', dextools: 'bnb',
  },
  base: {
    name: 'Base', short: 'BASE', native: 'ETH', color: '#0052FF', family: 'evm', id: 8453,
    gecko: 'base', goplus: '8453', honeypot: '8453', coingecko: 'base',
    rpc: ['https://base-rpc.publicnode.com', 'https://mainnet.base.org', 'https://base.drpc.org'],
    v4: ['0x498581ff718922c3f8e6a244956af099b2652b2b'],
    explorer: { token: 'https://basescan.org/token/', address: 'https://basescan.org/address/', tx: 'https://basescan.org/tx/' },
    examples: [['0x532f27101965dd16442E59d40670FaF5eBB142E4', 'BRETT'], ['0x4ed4E862860beD51a9570b96d89aF5E1B0Efefed', 'DEGEN'], ['0x0b3e328455c4059EEb9e3f84b5543F74E24e7E1b', 'VIRTUAL'], ['0x940181a94A35A4569E4529A3CDfB74e38FD98631', 'AERO'], ['0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', 'USDC'], ['0xd9aAEc86B65D86f6A7B5B1b0c42FFA531710b6CA', 'USDbC']],
    buy: ['Uniswap', 'https://app.uniswap.org/swap?chain=base&outputCurrency='], bubblemaps: 'base', dextools: 'base',
  },
  robinhood: {
    name: 'Robinhood Chain', short: 'RH', native: 'ETH', color: '#00C805', family: 'evm', id: 4663,
    gecko: 'robinhood', goplus: '4663', coingecko: 'robinhood',
    rpc: ['https://rpc.mainnet.chain.robinhood.com', 'https://robinhood-rpc.publicnode.com', 'https://robinhood.drpc.org'],
    v4: ['0x8366a39cc670b4001a1121b8f6a443a643e40951'],
    explorer: { token: 'https://robinhoodchain.blockscout.com/token/', address: 'https://robinhoodchain.blockscout.com/address/', tx: 'https://robinhoodchain.blockscout.com/tx/' },
    examples: [['0x008Df4b3E857D06c4603Aeb11F267ccD32ce2005', 'ROBINHOOD']],
    bubblemaps: null,
  },
  arbitrum: {
    name: 'Arbitrum', short: 'ARB', native: 'ETH', color: '#28A0F0', family: 'evm', id: 42161,
    gecko: 'arbitrum', goplus: '42161', coingecko: 'arbitrum-one',
    rpc: ['https://arb1.arbitrum.io/rpc', 'https://arbitrum-one-rpc.publicnode.com'],
    v4: ['0x360e68faccca8ca495c1b759fd9eee466db9fb32'],
    explorer: { token: 'https://arbiscan.io/token/', address: 'https://arbiscan.io/address/', tx: 'https://arbiscan.io/tx/' },
    examples: [['0x912CE59144191C1204E64559FE8253a0e49E6548', 'ARB']],
    buy: ['Uniswap', 'https://app.uniswap.org/swap?chain=arbitrum&outputCurrency='], bubblemaps: 'arbi', dextools: 'arbitrum',
  },
  polygon: {
    name: 'Polygon', short: 'POL', native: 'POL', color: '#8247E5', family: 'evm', id: 137,
    gecko: 'polygon_pos', goplus: '137', coingecko: 'polygon-pos',
    rpc: ['https://polygon-bor.publicnode.com', 'https://1rpc.io/matic'],
    v4: ['0x67366782805870060151383f4bbff9dab53e5cd6'],
    explorer: { token: 'https://polygonscan.com/token/', address: 'https://polygonscan.com/address/', tx: 'https://polygonscan.com/tx/' },
    examples: [['0xD6DF932A45C0f255f85145f286eA0b292B21C90B', 'AAVE']],
    buy: ['Uniswap', 'https://app.uniswap.org/swap?chain=polygon&outputCurrency='], bubblemaps: 'poly', dextools: 'polygon',
  },
  optimism: {
    name: 'Optimism', short: 'OP', native: 'ETH', color: '#FF0420', family: 'evm', id: 10,
    gecko: 'optimism', goplus: '10', coingecko: 'optimistic-ethereum',
    rpc: ['https://mainnet.optimism.io', 'https://optimism-rpc.publicnode.com'],
    blockscout: 'https://explorer.optimism.io',
    v4: ['0x9a13f98cb987694c9f086b1f5eb990eea8264ec3'],
    explorer: { token: 'https://optimistic.etherscan.io/token/', address: 'https://optimistic.etherscan.io/address/', tx: 'https://optimistic.etherscan.io/tx/' },
    examples: [['0x4200000000000000000000000000000000000042', 'OP']],
    buy: ['Uniswap', 'https://app.uniswap.org/swap?chain=optimism&outputCurrency='], dextools: 'optimism',
  },
  avalanche: {
    name: 'Avalanche', short: 'AVAX', native: 'AVAX', color: '#E84142', family: 'evm', id: 43114,
    gecko: 'avax', goplus: '43114', coingecko: 'avalanche',
    rpc: ['https://api.avax.network/ext/bc/C/rpc', 'https://avalanche-c-chain-rpc.publicnode.com'],
    v4: ['0x06380c0e0912312b5150364b9dc4542ba0dbbc85'],
    explorer: { token: 'https://snowtrace.io/token/', address: 'https://snowtrace.io/address/', tx: 'https://snowtrace.io/tx/' },
    examples: [['0x420FcA0121DC28039145009570975747295f2329', 'COQ']],
    buy: ['Uniswap', 'https://app.uniswap.org/swap?chain=avalanche&outputCurrency='], bubblemaps: 'avax', dextools: 'avalanche',
  },
  monad: {
    name: 'Monad', short: 'Monad', native: 'MON', color: '#836EF9', family: 'evm', id: 143, extra: true,
    gecko: 'monad', goplus: '143', coingecko: 'monad',
    rpc: ['https://rpc.monad.xyz', 'https://monad.drpc.org'],
    v4: ['0x188d586ddcf52439676ca21a244753fa19f9ea8e'],
    explorer: { token: 'https://monadvision.com/address/', address: 'https://monadvision.com/address/', tx: 'https://monadvision.com/tx/' },
    examples: [['0x350035555E10d9AfAF1566AaebfCeD5BA6C27777', 'CHOG']],
  },
  berachain: {
    name: 'Berachain', short: 'Berachain', native: 'BERA', color: '#F6A623', family: 'evm', id: 80094, extra: true,
    gecko: 'berachain', goplus: '80094', coingecko: 'berachain',
    rpc: ['https://rpc.berachain.com', 'https://berachain-rpc.publicnode.com'],
    explorer: { token: 'https://berascan.com/token/', address: 'https://berascan.com/address/', tx: 'https://berascan.com/tx/' },
    examples: [['0xc0D1aC00A30fA4e30e44AFc7313d6312c87E21dF', 'KDK']],
  },
  sonic: {
    name: 'Sonic', short: 'Sonic', native: 'S', color: '#FE9A4C', family: 'evm', id: 146, extra: true,
    gecko: 'sonic', goplus: '146', coingecko: 'sonic',
    rpc: ['https://rpc.soniclabs.com', 'https://sonic-rpc.publicnode.com'],
    explorer: { token: 'https://sonicscan.org/token/', address: 'https://sonicscan.org/address/', tx: 'https://sonicscan.org/tx/' },
    examples: [['0x3333b97138D4b086720b5aE8A7844b1345a33333', 'SHADOW']],
  },
  linea: {
    name: 'Linea', short: 'Linea', native: 'ETH', color: '#61DFFF', family: 'evm', id: 59144, extra: true,
    gecko: 'linea', goplus: '59144', coingecko: 'linea',
    rpc: ['https://rpc.linea.build', 'https://linea-rpc.publicnode.com'],
    explorer: { token: 'https://lineascan.build/token/', address: 'https://lineascan.build/address/', tx: 'https://lineascan.build/tx/' },
    examples: [['0x1789e0043623282D5DCc7F213d703C6D8BAfBB04', 'LINEA']],
  },
  scroll: {
    name: 'Scroll', short: 'Scroll', native: 'ETH', color: '#FFDBB0', family: 'evm', id: 534352, extra: true,
    gecko: 'scroll', goplus: '534352', coingecko: 'scroll',
    rpc: ['https://rpc.scroll.io', 'https://scroll-rpc.publicnode.com'],
    explorer: { token: 'https://scrollscan.com/token/', address: 'https://scrollscan.com/address/', tx: 'https://scrollscan.com/tx/' },
    examples: [['0xd29687c813D741E2F938F4aC377128810E217b1b', 'SCR']],
  },
  blast: {
    name: 'Blast', short: 'Blast', native: 'ETH', color: '#FCFC03', family: 'evm', id: 81457, extra: true,
    gecko: 'blast', goplus: '81457', coingecko: 'blast',
    rpc: ['https://81457.rpc.thirdweb.com', 'https://rpc.blast.io'],
    v4: ['0x1631559198a9e474033433b2958dabc135ab6446'],
    explorer: { token: 'https://blastscan.io/token/', address: 'https://blastscan.io/address/', tx: 'https://blastscan.io/tx/' },
    examples: [],
  },
  mantle: {
    name: 'Mantle', short: 'Mantle', native: 'MNT', color: '#65B3AE', family: 'evm', id: 5000, extra: true,
    gecko: 'mantle', goplus: '5000', coingecko: 'mantle',
    rpc: ['https://rpc.mantle.xyz', 'https://mantle-rpc.publicnode.com'],
    explorer: { token: 'https://mantlescan.xyz/token/', address: 'https://mantlescan.xyz/address/', tx: 'https://mantlescan.xyz/tx/' },
    examples: [['0x4515A45337F461A11Ff0FE8aBF3c606AE5dC00c9', 'MOE']],
  },
  zksync: {
    name: 'zkSync Era', short: 'zkSync', native: 'ETH', color: '#4E529A', family: 'evm', id: 324, extra: true,
    gecko: 'zksync', goplus: '324', coingecko: 'zksync',
    rpc: ['https://mainnet.era.zksync.io', 'https://zksync.drpc.org'],
    explorer: { token: 'https://era.zksync.network/address/', address: 'https://era.zksync.network/address/', tx: 'https://era.zksync.network/tx/' },
    examples: [['0x5A7d6b2F92C77FAD6CCaBd7EE0624E64907Eaf3E', 'ZK']],
  },
  cronos: {
    name: 'Cronos', short: 'Cronos', native: 'CRO', color: '#1199FA', family: 'evm', id: 25, extra: true,
    gecko: 'cro', goplus: '25', coingecko: 'cronos',
    rpc: ['https://evm.cronos.org', 'https://cronos-evm-rpc.publicnode.com'],
    explorer: { token: 'https://cronoscan.com/token/', address: 'https://cronoscan.com/address/', tx: 'https://cronoscan.com/tx/' },
    examples: [['0x2D03bECE6747ADC00E1a131BBA1469C15fD11e03', 'VVS']],
  },
  gnosischain: {
    name: 'Gnosis', short: 'Gnosis', native: 'XDAI', color: '#3E6957', family: 'evm', id: 100, extra: true,
    gecko: 'xdai', goplus: '100', coingecko: 'xdai',
    rpc: ['https://rpc.gnosischain.com', 'https://gnosis-rpc.publicnode.com'],
    explorer: { token: 'https://gnosisscan.io/token/', address: 'https://gnosisscan.io/address/', tx: 'https://gnosisscan.io/tx/' },
    examples: [['0x9C58BAcC331c9aa871AFD802DB6379a98e80CEdb', 'GNO']],
  },
  unichain: {
    name: 'Unichain', short: 'Unichain', native: 'ETH', color: '#F50DB4', family: 'evm', id: 130, extra: true,
    gecko: 'unichain', goplus: '130', coingecko: 'unichain',
    rpc: ['https://mainnet.unichain.org', 'https://unichain-rpc.publicnode.com'],
    v4: ['0x1f98400000000000000000000000000000000004'],
    explorer: { token: 'https://uniscan.xyz/token/', address: 'https://uniscan.xyz/address/', tx: 'https://uniscan.xyz/tx/' },
    examples: [['0xe64dF0C18c010BDfba5093a3Fed7Bb6ceabec22C', 'AGS']],
  },
  worldchain: {
    name: 'World Chain', short: 'World', native: 'ETH', color: '#9BA3AF', family: 'evm', id: 480, extra: true,
    gecko: 'world-chain', goplus: '480', coingecko: 'world-chain',
    rpc: ['https://worldchain-mainnet.g.alchemy.com/public', 'https://worldchain.drpc.org'],
    v4: ['0xb1860d529182ac3bc1f51fa2abd56662b7d13f33'],
    explorer: { token: 'https://worldscan.org/token/', address: 'https://worldscan.org/address/', tx: 'https://worldscan.org/tx/' },
    examples: [['0xF0eA303De14685ef940F8095e8B995d4A2DEB592', 'ORB']],
  },
  abstract: {
    name: 'Abstract', short: 'Abstract', native: 'ETH', color: '#00DE73', family: 'evm', id: 2741, extra: true,
    gecko: 'abstract', goplus: '2741', coingecko: 'abstract',
    rpc: ['https://api.mainnet.abs.xyz', 'https://abstract.drpc.org'],
    explorer: { token: 'https://abscan.org/token/', address: 'https://abscan.org/address/', tx: 'https://abscan.org/tx/' },
    examples: [['0x9eBe3A824Ca958e4b3Da772D2065518F009CBa62', 'PENGU']],
  },
  hyperevm: {
    name: 'HyperEVM', short: 'HyperEVM', native: 'HYPE', color: '#97FCE4', family: 'evm', id: 999, extra: true,
    gecko: 'hyperevm', coingecko: 'hyperevm',
    rpc: ['https://rpc.hyperliquid.xyz/evm', 'https://hyperliquid.drpc.org'],
    explorer: { token: 'https://hyperevmscan.io/token/', address: 'https://hyperevmscan.io/address/', tx: 'https://hyperevmscan.io/tx/' },
    examples: [['0x000000000000780555bD0BCA3791f89f9542c2d6', 'KNTQ']],
  },
  plasma: {
    name: 'Plasma', short: 'Plasma', native: 'XPL', color: '#162F29', family: 'evm', id: 9745, extra: true,
    gecko: 'plasma', goplus: '9745', coingecko: 'plasma',
    rpc: ['https://rpc.plasma.to'],
    explorer: { token: 'https://plasmascan.to/token/', address: 'https://plasmascan.to/address/', tx: 'https://plasmascan.to/tx/' },
    examples: [['0x92A01Ab7317Ac318b39b00EB6704ba56F0245D7a', 'TRILLIONS']],
  },
  ink: {
    name: 'Ink', short: 'Ink', native: 'ETH', color: '#7132F5', family: 'evm', id: 57073, extra: true,
    gecko: 'ink', coingecko: 'ink',
    rpc: ['https://rpc-gel.inkonchain.com', 'https://ink.drpc.org'],
    v4: ['0x360e68faccca8ca495c1b759fd9eee466db9fb32'],
    explorer: { token: 'https://explorer.inkonchain.com/token/', address: 'https://explorer.inkonchain.com/address/', tx: 'https://explorer.inkonchain.com/tx/' },
    examples: [['0x0606FC632ee812bA970af72F8489baAa443C4B98', 'ANITA']],
  },
  soneium: {
    name: 'Soneium', short: 'Soneium', native: 'ETH', color: '#4E5BFF', family: 'evm', id: 1868, extra: true,
    gecko: 'soneium', goplus: '1868', coingecko: 'soneium',
    rpc: ['https://rpc.soneium.org', 'https://soneium.drpc.org'],
    v4: ['0x360e68faccca8ca495c1b759fd9eee466db9fb32'],
    explorer: { token: 'https://soneium.blockscout.com/token/', address: 'https://soneium.blockscout.com/address/', tx: 'https://soneium.blockscout.com/tx/' },
    examples: [['0x2CAE934a1e84F693fbb78CA5ED3B0A6893259441', 'ASTR']],
  },
  pulsechain: {
    name: 'PulseChain', short: 'PulseChain', native: 'PLS', color: '#E13DAF', family: 'evm', id: 369, extra: true,
    gecko: 'pulsechain', coingecko: 'pulsechain',
    rpc: ['https://rpc.pulsechain.com', 'https://pulsechain-rpc.publicnode.com'],
    explorer: { token: 'https://otter.pulsechain.com/address/', address: 'https://otter.pulsechain.com/address/', tx: 'https://otter.pulsechain.com/tx/' },
    examples: [['0x95B303987A60C71504D99Aa1b13B4DA07b0790ab', 'PLSX'], ['0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39', 'HEX']],
  },
  opbnb: {
    name: 'opBNB', short: 'opBNB', native: 'BNB', color: '#F0B90B', family: 'evm', id: 204, extra: true,
    gecko: 'opbnb', goplus: '204', coingecko: 'opbnb',
    rpc: ['https://opbnb-mainnet-rpc.bnbchain.org', 'https://opbnb-rpc.publicnode.com'],
    explorer: { token: 'https://opbnb.bscscan.com/token/', address: 'https://opbnb.bscscan.com/address/', tx: 'https://opbnb.bscscan.com/tx/' },
    examples: [['0x4200000000000000000000000000000000000006', 'WBNB']],
  },
};

export const isEvmAddress = (a) => /^0x[0-9a-fA-F]{40}$/.test(a || '');
export const isSolanaAddress = (a) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a || '');

/** v4 could scan any chain DexScreener lists. So can v5: chains outside the registry get the checks that need no node. */
const OTHER = { tron: { name: 'Tron', goplus: 'tron', coingecko: 'tron', color: '#EF0027', explorer: { token: 'https://tronscan.org/#/token20/', address: 'https://tronscan.org/#/address/', tx: 'https://tronscan.org/#/transaction/' } }, sui: { name: 'Sui', gecko: 'sui-network', coingecko: 'sui', color: '#4DA2FF', explorer: { token: 'https://suivision.xyz/coin/', address: 'https://suivision.xyz/account/', tx: 'https://suivision.xyz/txblock/' } }, ton: { name: 'TON', coingecko: 'the-open-network', color: '#0098EA', explorer: { token: 'https://tonviewer.com/', address: 'https://tonviewer.com/', tx: 'https://tonviewer.com/transaction/' } }, aptos: { name: 'Aptos', color: '#06F7F7' } };
export function getChain(key) {
  if (CHAINS[key]) return CHAINS[key];
  const name = String(key || '').replace(/[^a-z0-9-]/gi, ''); const page = `https://dexscreener.com/${name}/`;
  return { name: name.charAt(0).toUpperCase() + name.slice(1), short: name.toUpperCase(), native: '', color: '#888888', family: 'other', gecko: name, rpc: [], examples: [], explorer: { token: page, address: page, tx: page }, ...OTHER[name] };
}

/** Normalise what a user pasted (explorer URL, GeckoTerminal id, stray spaces) into an address. */
export function parseAddress(input) {
  const raw = String(input || '').trim();
  const evm = raw.match(/0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/);
  if (evm) return evm[0];
  const sol = raw.split(/[^1-9A-HJ-NP-Za-km-z]+/).filter(isSolanaAddress).pop();
  // Sui, TON, Tron, NEAR and other formats: accept one unbroken token-like string, exactly as pasted.
  const other = raw.match(/0x[0-9a-fA-F]{60,64}::\w+::\w+/)?.[0] || raw.split(/[\s/?#&=]+/).filter((x) => /^[\w.:-]{20,120}$/.test(x) && !/^0x[0-9a-f]*$/i.test(x)).pop();
  if (sol && !(other && other.length > sol.length && other.includes(sol))) return sol;
  return other || sol || null;
}

const DEAD = new Set(['0x0000000000000000000000000000000000000000', '0x000000000000000000000000000000000000dead',
  '0x0000000000000000000000000000000000000001', '0xdead000000000000000042069420694206942069', '1nc1nerator11111111111111111111111111111111']);
export const isDead = (a) => DEAD.has(/^0x/i.test(a || '') ? a.toLowerCase() : a);

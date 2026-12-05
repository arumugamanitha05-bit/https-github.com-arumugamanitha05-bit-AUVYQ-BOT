export interface ArbitrageOpportunity {
  id: string;
  symbol: string;
  buyExchange: string;
  buyPrice: number;
  sellExchange: string;
  sellPrice: number;
  spreadPercent: number;
  estimatedProfitUsdt: number;
  liquidityScore: 'HIGH' | 'MEDIUM' | 'LOW';
  timestamp: number;
}

export function scanArbitrageOpportunities(): ArbitrageOpportunity[] {
  const pairs = ['BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'XRP/USDT', 'ADA/USDT', 'DOGE/USDT', 'AVAX/USDT', 'LINK/USDT'];
  const exchanges = ['Binance', 'Bybit', 'OKX', 'Kraken', 'Coinbase'];
  
  const opportunities: ArbitrageOpportunity[] = [];
  
  pairs.forEach((symbol, idx) => {
    // Generate realistic slight variances between exchanges
    const basePrice = symbol.includes('BTC') ? 95000 : symbol.includes('ETH') ? 3500 : symbol.includes('SOL') ? 190 : symbol.includes('XRP') ? 2.4 : 50;
    
    // Pick two different exchanges
    const buyExIdx = idx % exchanges.length;
    const sellExIdx = (idx + 2) % exchanges.length;
    if (buyExIdx === sellExIdx) return;
    
    const buyEx = exchanges[buyExIdx];
    const sellEx = exchanges[sellExIdx];
    
    const varianceBuy = 1 + (Math.sin(idx * 1.5) * 0.004);
    const varianceSell = 1 + (Math.cos(idx * 2.1) * 0.006) + 0.003; // slightly higher
    
    const buyPrice = Number((basePrice * varianceBuy).toFixed(4));
    const sellPrice = Number((basePrice * varianceSell).toFixed(4));
    
    if (sellPrice > buyPrice) {
      const spreadPercent = Number((((sellPrice - buyPrice) / buyPrice) * 100).toFixed(2));
      if (spreadPercent >= 0.4) {
        opportunities.push({
          id: `arb-${symbol.replace('/', '-')}-${idx}`,
          symbol,
          buyExchange: buyEx,
          buyPrice,
          sellExchange: sellEx,
          sellPrice,
          spreadPercent,
          estimatedProfitUsdt: Number((1000 * (spreadPercent / 100)).toFixed(2)),
          liquidityScore: spreadPercent > 1.5 ? 'MEDIUM' : 'HIGH',
          timestamp: Date.now() - (idx * 45000),
        });
      }
    }
  });

  return opportunities.sort((a, b) => b.spreadPercent - a.spreadPercent);
}

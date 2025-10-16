import * as ccxt from "ccxt";
import dotenv from "dotenv";

dotenv.config();

// 配置 API 密钥
const bybitApiKey: string = process.env.BYBIT_API_KEY || "";
const bybitSecret: string = process.env.BYBIT_SECRET || "";
const bitgetApiKey: string = process.env.BITGET_API_KEY || "";
const bitgetSecret: string = process.env.BITGET_SECRET || "";
const password: string = process.env.BITGET_PASSPHRASE || "";

// 初始化交易所
const bybit = new ccxt.binance({
  apiKey: bybitApiKey,
  secret: bybitSecret,
  enableRateLimit: true,
  options: {
    defaultType: "future", // 设置为期货市场
  },
});

const bitget = new ccxt.bitget({
  apiKey: bitgetApiKey,
  secret: bitgetSecret,
  password: password,
  enableRateLimit: true,
  options: {
    defaultType: "spot", // 设置为现货市场
  },
});

// 交易对和数量
const symbol: string = "COAI/USDT:USDT";
const MYX = "COAI";
const spot = "COAI/USDT";
const amount: number = 10; // 交易数量（1 单位）

async function checkBitgetBalance(): Promise<number | null> {
  try {
    const balance = await bitget.fetchBalance();
    // console.log("Bitget Balance:", balance);

    const myxBalance = (balance.free as any)?.[MYX] || 0;
    console.log(`Available ${MYX}: ${myxBalance}`);

    return myxBalance;
  } catch (error) {
    console.error(`Error fetching Bitget balance: ${error}`);
    return null;
  }
}

async function getPrices(): Promise<{
  bybitBid: number | null;
  bybitAsk: number | null;
  bitgetBid: number | null;
  bitgetAsk: number | null;
}> {
  try {
    // 同时获取 Bybit 期货和 Bitget 现货订单簿
    const [bybitOrderbook, bitgetOrderbook] = await Promise.all([
      bybit.fetchOrderBook(symbol),
      bitget.fetchOrderBook(spot),
    ]);
    // console.log(bybitOrderbook);
    // console.log(bitgetOrderbook);

    const bybitBid: number = Number(bybitOrderbook.bids[0][0]); // 最高买价
    const bybitAsk: number = Number(bybitOrderbook.asks[0][0]); // 最低卖价
    const bitgetBid: number = Number(bitgetOrderbook.bids[0][0]); // 最高买价
    const bitgetAsk: number = Number(bitgetOrderbook.asks[0][0]); // 最低卖价

    // console.log(`Bybit Futures - Bid: ${bybitBid}, Ask: ${bybitAsk}`);
    // console.log(`Bitget Spot - Bid: ${bitgetBid}, Ask: ${bitgetAsk}`);

    return { bybitBid, bybitAsk, bitgetBid, bitgetAsk };
  } catch (error) {
    console.error(`Error fetching prices: ${error}`);
    return { bybitBid: null, bybitAsk: null, bitgetBid: null, bitgetAsk: null };
  }
}

async function placeOrders(): Promise<void> {
  try {
    // 获取当前价格
    const { bybitBid, bybitAsk, bitgetBid, bitgetAsk } = await getPrices();
    if (!bybitBid || !bybitAsk || !bitgetBid || !bitgetAsk) {
      console.log("Failed to fetch prices, aborting trade.");
      return;
    }

    // 检查套利条件：现货买1价格 > 合约卖1价格
    const priceDifference = bitgetBid - bybitAsk;
    console.log(
      `Price difference (Spot Bid - Futures Ask): ${priceDifference}`
    );
    console.log(`Spot Bid: ${bitgetBid}, Futures Ask: ${bybitAsk}`);
    console.log(bitgetBid / bybitAsk);
    // 只有当现货买1 > 合约卖1时才执行平仓操作
    if (bitgetBid >= bybitAsk * 0.982) {
      console.log("Arbitrage opportunity detected! Closing positions...");

      // 在 Bybit 上平多仓（卖出合约）
      const bybitCloseOrder = await bybit.createOrder(
        symbol,
        "market",
        "buy",
        amount,
        undefined,
        {
          reduce_only: true, // 确保是平仓操作
        }
      );
      console.log("Bybit Futures Close Long Position:", bybitCloseOrder);

      // 在 Bitget 上卖出现货
      const bitgetSellOrder = await bitget.createOrder(
        spot,
        "market",
        "sell",
        amount
      );
      console.log("Bitget Spot Sell Order:", bitgetSellOrder);

      console.log(`Profit from arbitrage: ${priceDifference * amount} USDT`);
    } else {
      console.log(
        "No arbitrage opportunity. Condition not met: Spot Bid <= Futures Ask"
      );
    }
  } catch (error) {
    console.error(`Error placing orders: ${error}`);
  }
}

async function main(): Promise<void> {
  try {
    let myxBalance = await checkBitgetBalance();
    while (myxBalance !== null && myxBalance >= amount) {
      await placeOrders();
      myxBalance = await checkBitgetBalance();
    }
  } catch (error) {
    console.error(`Error in main: ${error}`);
  }
}

main().catch(console.error);

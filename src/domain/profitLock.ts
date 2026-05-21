export type ProfitLockInput = {
  baselineEquity: number;
  currentEquity: number;
  profitTriggerPercent: number;
  profitLockPercent: number;
};

export type ProfitLockResult = {
  shouldLock: boolean;
  amountToLock: number;
  newBaseline: number;
  profit: number;
};

export function calculateProfitLock(input: ProfitLockInput): ProfitLockResult {
  const profit = input.currentEquity - input.baselineEquity;
  const triggerAmount = input.baselineEquity * input.profitTriggerPercent;

  if (profit <= 0 || profit < triggerAmount) {
    return {
      shouldLock: false,
      amountToLock: 0,
      newBaseline: input.baselineEquity,
      profit
    };
  }

  const amountToLock = Number((profit * input.profitLockPercent).toFixed(8));
  const remainingProfit = profit - amountToLock;

  return {
    shouldLock: true,
    amountToLock,
    newBaseline: Number((input.baselineEquity + remainingProfit).toFixed(8)),
    profit
  };
}

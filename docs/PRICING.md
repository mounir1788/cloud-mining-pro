# Plan pricing (how the default hashrates were calculated)

The operator chose, for each plan, a price, a duration and a **target total payout** to the customer.
The hashrate of each plan is the hashrate that produces that payout **if** the farm keeps earning the
assumed amount per TH/s per day:

    hashrate = target payout ÷ (days × net USDT per TH/s per day)       (rounded up to 0.01)

The fixed rate is **0.021 USDT per TH/s per day** (`dailyRewardPerTh` of each plan). Customers
receive exactly this, in USDT, for each recorded day; the operator keeps the mined BTC. For
reference, a farm earned roughly 0.045 USDT per TH/s per day gross at the time of writing, so with
free electricity the farm's output covers the fixed rate about twice over.

| Plan | Price | Days | Total payout | Hashrate | Customer gain | Operator vs. mining it himself |
|---|---|---|---|---|---|---|
| Welcome (free) | 0 | 70 | 2 | 1.37 TH/s | +2 | −2 |
| Mini | 20 | 47 | 24 | 24.32 TH/s | +4 (20%) | −4 |
| Basic | 45 | 50 | 57 | 54.29 TH/s | +12 (26.7%) | −12 |
| Standard | 105 | 43 | 130 | 143.97 TH/s | +25 (23.8%) | −25 |
| Pro | 500 | 39 | 700 | 854.71 TH/s | +200 (40%) | −200 |
| Elite | 1100 | 32 | 1520 | 2261.91 TH/s | +420 (38.2%) | −420 |

One of each plan needs 3,340.57 TH/s; the capacity cap (`live.farmCapacityTh`) marks plans sold out
when the farm cannot cover them.

## What this means

* **The payout is fixed, so the BTC risk is the operator's.** If BTC or the hashprice falls, the
  operator still owes the fixed USDT; if they rise, the operator keeps the gain.
* **Coverage gate.** New contracts are sold only while the farm's actual recorded earnings per TH/s
  (7-day average, after `live.maintenanceFeePercent`) are at least the plan's fixed rate. With free
  electricity, set the fee to 0. Existing contracts keep being paid their fixed rate.
* **Value transferred.** Selling a contract gives the customer the payout amount for the price; the
  difference (20–40% above the price, see table) is the cost of receiving the money up front.
* Re-calculate whenever the hashprice changes, in *Admin → Plans*.

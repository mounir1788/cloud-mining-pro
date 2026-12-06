"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/client";

const DAY_MS = 86_400_000;

/** Display-only estimate of today's not-yet-credited simulated reward (UTC day fraction). */
export function AccruingTicker({ dailyReward, running, serverTime }: { dailyReward: string; running: boolean; serverTime: string }) {
  const { num } = useI18n();
  // Offset between server and client clocks so the ticker follows server UTC.
  const [offset] = useState(() => new Date(serverTime).getTime() - Date.now());
  const [value, setValue] = useState<number>(0);
  useEffect(() => {
    if (!running) return;
    const tick = () => setValue(Number(dailyReward) * (((Date.now() + offset) % DAY_MS) / DAY_MS));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [dailyReward, running, offset]);
  return <span className="num" data-testid="accruing">{num(running ? value : 0, 8)}</span>;
}

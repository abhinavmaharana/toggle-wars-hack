"use client";

import { useEffect, useRef, useState } from "react";
import type { OrderEvent } from "@/lib/sim";

const FEED_MAX = 6;
const LANE_MAX = 4;
/** Gap between orders dripping into view. The server returns them five at a time. */
const DRIP_MS = 220;

type Stream = {
  /** Newest first: the orders shown arriving in step 1. */
  orders: OrderEvent[];
  /** Newest first, per lane (0 control, 1 WhatsApp, 2 AI call): the chips shown landing in step 2. */
  lanes: [OrderEvent[], OrderEvent[], OrderEvent[]];
  /** Simulated orders per second over the last few seconds, while streaming. */
  rate: number;
};

/**
 * Turns the server's five-order feed snapshot into a steady stream for the animations: new orders drip
 * in one by one, and each lands in its lane. Purely presentational; the counts come from the SimState.
 */
export function useOrderStream(feed: OrderEvent[], nextId: number, running: boolean): Stream {
  const [orders, setOrders] = useState<OrderEvent[]>([]);
  const [lanes, setLanes] = useState<Stream["lanes"]>([[], [], []]);
  const [rate, setRate] = useState(0);
  const shown = useRef(0);
  const lastNext = useRef(nextId);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const nextRef = useRef(nextId);
  const samples = useRef<[number, number][]>([]);

  useEffect(() => {
    nextRef.current = nextId;
  }, [nextId]);

  useEffect(() => {
    // The server's ids restart after a reset: clear the stream.
    if (nextId < lastNext.current) {
      shown.current = 0;
      timers.current.push(
        setTimeout(() => {
          setOrders([]);
          setLanes([[], [], []]);
        }, 0),
      );
    }
    lastNext.current = nextId;
    const fresh = feed.filter((e) => e.id > shown.current).sort((a, b) => a.id - b.id);
    if (!fresh.length) return;
    shown.current = fresh[fresh.length - 1].id;
    fresh.forEach((e, i) => {
      timers.current.push(
        setTimeout(() => {
          setOrders((o) => [e, ...o.filter((x) => x.id !== e.id)].slice(0, FEED_MAX));
          setLanes((l) => l.map((x, k) => (k === e.arm ? [e, ...x.filter((y) => y.id !== e.id)].slice(0, LANE_MAX) : x)) as Stream["lanes"]);
        }, i * DRIP_MS),
      );
    });
  }, [feed, nextId]);

  useEffect(() => {
    const list = timers.current;
    return () => list.forEach(clearTimeout);
  }, []);

  useEffect(() => {
    if (!running) {
      samples.current = [];
      return;
    }
    const t = setInterval(() => {
      const now = performance.now();
      const s = samples.current;
      s.push([now, nextRef.current]);
      while (s.length > 2 && now - s[0][0] > 6000) s.shift();
      const [t0, n0] = s[0];
      const dt = (now - t0) / 1000;
      setRate(dt > 0.5 ? Math.max(0, (nextRef.current - n0) / dt) : 0);
    }, 1000);
    return () => clearInterval(t);
  }, [running]);

  return { orders, lanes, rate: running ? rate : 0 };
}

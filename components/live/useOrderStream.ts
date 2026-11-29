"use client";

import { useEffect, useRef, useState } from "react";
import type { OrderEvent } from "@/lib/sim";

const FEED_MAX = 5;
const LANE_MAX = 4;
/** Gap between orders dripping into view. The server returns the newest five per round trip, so the
 * gap stretches to fill the time between round trips, keeping the stream steady instead of bursty. */
const DRIP_MIN = 170;
const DRIP_MAX = 520;
const DRIP_FIRST = 320;

const newest = (a: OrderEvent, b: OrderEvent) => b.id - a.id;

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
  const lastBatchAt = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const nextRef = useRef(nextId);
  const samples = useRef<[number, number][]>([]);

  useEffect(() => {
    nextRef.current = nextId;
  }, [nextId]);

  useEffect(() => {
    const later = (fn: () => void, ms: number) => {
      const t = setTimeout(() => {
        timers.current.delete(t);
        fn();
      }, ms);
      timers.current.add(t);
    };
    // The server's ids restart after a reset: clear the stream.
    if (nextId < lastNext.current) {
      shown.current = 0;
      lastBatchAt.current = 0;
      timers.current.forEach(clearTimeout);
      timers.current.clear();
      later(() => {
        setOrders([]);
        setLanes([[], [], []]);
      }, 0);
    }
    lastNext.current = nextId;
    const fresh = feed.filter((e) => e.id > shown.current).sort((a, b) => a.id - b.id);
    if (!fresh.length) return;
    shown.current = fresh[fresh.length - 1].id;
    const now = performance.now();
    const since = lastBatchAt.current ? now - lastBatchAt.current : 0;
    lastBatchAt.current = now;
    const gap = since ? Math.min(DRIP_MAX, Math.max(DRIP_MIN, (since * 0.85) / fresh.length)) : DRIP_FIRST;
    fresh.forEach((e, i) => {
      later(() => {
        setOrders((o) => [e, ...o.filter((x) => x.id !== e.id)].sort(newest).slice(0, FEED_MAX));
        setLanes((l) => l.map((x, k) => (k === e.arm ? [e, ...x.filter((y) => y.id !== e.id)].sort(newest).slice(0, LANE_MAX) : x)) as Stream["lanes"]);
      }, i * gap);
    });
  }, [feed, nextId]);

  useEffect(() => {
    const set = timers.current;
    return () => set.forEach(clearTimeout);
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

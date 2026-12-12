import { useCallback, useEffect, useRef, useState } from 'react';
import { useFeed } from '../v7/data';
import { functionsBaseUrl, supabase } from '../lib/supabase';
import { playAlertChime } from '../tlabAnalytics';
import type {
  DeskLevelsFeed,
  DeskPriceAlert,
  NewsImpactFeed,
  PlanResultsFeed,
  RoundHistoryFeed,
} from './types';

export function useDeskLevels() {
  return useFeed<DeskLevelsFeed>('desk_levels.json', 60_000);
}

export function useRoundHistory() {
  return useFeed<RoundHistoryFeed>('round_history.json', 90_000);
}

export function usePlanResults() {
  return useFeed<PlanResultsFeed>('plan_results.json', 120_000);
}

export function useNewsImpact() {
  return useFeed<NewsImpactFeed>('news_impact_stats.json', 90_000);
}

const LOCAL_ALERT_KEY = 'tlab_v12_price_alerts';
const LOCAL_CLIENT_ID_KEY = 'tlab_v12_client_id';

function getOrCreateClientId(): string {
  try {
    const existing = localStorage.getItem(LOCAL_CLIENT_ID_KEY);
    if (existing && existing.length >= 12) return existing;
    const id = `tlab_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
    localStorage.setItem(LOCAL_CLIENT_ID_KEY, id);
    return id;
  } catch {
    return 'tlab_anon_client';
  }
}

function readLocalAlerts(): DeskPriceAlert[] {
  try {
    const raw = localStorage.getItem(LOCAL_ALERT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalAlerts(items: DeskPriceAlert[]) {
  try {
    localStorage.setItem(LOCAL_ALERT_KEY, JSON.stringify(items.slice(0, 50)));
  } catch {
    // ignore quota error
  }
}

export function useSyncedPriceAlerts(userId: string | null | undefined, livePrice?: number) {
  const [alerts, setAlerts] = useState<DeskPriceAlert[]>(() => readLocalAlerts());
  const [triggeredBanner, setTriggeredBanner] = useState<DeskPriceAlert | null>(null);
  const [syncMode, setSyncMode] = useState<'supabase' | 'local'>('local');
  const prevPriceRef = useRef<number | null>(null);

  const loadAlerts = useCallback(async () => {
    if (supabase && userId) {
      const { data, error } = await supabase
        .from('price_alerts')
        .select('id, target_price, direction, label, channel, is_active, triggered_at, created_at')
        .order('created_at', { ascending: false })
        .limit(50);
      if (!error && Array.isArray(data)) {
        setSyncMode('supabase');
        setAlerts(
          data.map((r: any) => ({
            id: String(r.id),
            target_price: Number(r.target_price),
            direction: r.direction === 'below' ? 'below' : 'above',
            label: String(r.label || ''),
            channel: r.channel === 'telegram' ? 'telegram' : 'web',
            is_active: Boolean(r.is_active),
            triggered_at: r.triggered_at || null,
            created_at: String(r.created_at || new Date().toISOString()),
            source: 'supabase',
          }))
        );
        return;
      }
    }
    setSyncMode('local');
    setAlerts(readLocalAlerts());
  }, [userId]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  const addAlert = useCallback(
    async (targetPrice: number, currentPrice: number | null, label = '', channel: 'web' | 'telegram' = 'web') => {
      const px = Math.round(targetPrice * 100) / 100;
      if (!Number.isFinite(px) || px <= 0) return null;
      const direction: 'above' | 'below' = currentPrice && px < currentPrice ? 'below' : 'above';
      const cleanLabel = label.trim().slice(0, 100) || `แจ้งเตือนราคา $${px.toLocaleString('en-US')}`;

      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }

      if (supabase && userId) {
        const { data, error } = await supabase
          .from('price_alerts')
          .insert({
            symbol: 'XAUUSD',
            target_price: px,
            direction,
            label: cleanLabel,
            channel,
            is_active: true,
          })
          .select('id, target_price, direction, label, channel, is_active, triggered_at, created_at')
          .single();

        if (!error && data) {
          const item: DeskPriceAlert = {
            id: String(data.id),
            target_price: Number(data.target_price),
            direction: data.direction === 'below' ? 'below' : 'above',
            label: String(data.label || ''),
            channel: data.channel === 'telegram' ? 'telegram' : 'web',
            is_active: Boolean(data.is_active),
            triggered_at: data.triggered_at || null,
            created_at: String(data.created_at),
            source: 'supabase',
          };
          setSyncMode('supabase');
          setAlerts((prev) => [item, ...prev].slice(0, 50));
          return item;
        }
      }

      const localItem: DeskPriceAlert = {
        id: `loc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        target_price: px,
        direction,
        label: cleanLabel,
        channel: 'web',
        is_active: true,
        triggered_at: null,
        created_at: new Date().toISOString(),
        source: 'local',
      };
      setAlerts((prev) => {
        const next = [localItem, ...prev].slice(0, 50);
        writeLocalAlerts(next);
        return next;
      });
      return localItem;
    },
    [userId]
  );

  const removeAlert = useCallback(
    async (id: string) => {
      if (supabase && userId && !id.startsWith('loc_')) {
        await supabase.from('price_alerts').delete().eq('id', Number(id));
      }
      setAlerts((prev) => {
        const next = prev.filter((a) => a.id !== id);
        if (!userId || id.startsWith('loc_')) writeLocalAlerts(next);
        return next;
      });
    },
    [userId]
  );

  // Live trigger monitor
  useEffect(() => {
    if (!livePrice || !Number.isFinite(livePrice) || livePrice < 500) return;
    const prev = prevPriceRef.current;
    prevPriceRef.current = livePrice;
    if (prev === null) return;

    const hit = alerts.find(
      (a) =>
        a.is_active &&
        ((a.direction === 'above' && livePrice >= a.target_price) ||
          (a.direction === 'below' && livePrice <= a.target_price))
    );
    if (!hit) return;

    const nowIso = new Date().toISOString();
    setTriggeredBanner(hit);
    try {
      playAlertChime();
    } catch {
      // ignore audio block
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification('TLaB Gold — แจ้งเตือนระดับราคา', {
          body: `${hit.label} แตะราคา $${livePrice.toLocaleString('en-US')}`,
        });
      } catch {
        // ignore
      }
    }

    setAlerts((list) => {
      const next = list.map((a) => (a.id === hit.id ? { ...a, is_active: false, triggered_at: nowIso } : a));
      if (hit.source === 'local') writeLocalAlerts(next);
      return next;
    });

    if (supabase && userId && hit.source === 'supabase') {
      supabase
        .from('price_alerts')
        .update({ is_active: false, triggered_at: nowIso })
        .eq('id', Number(hit.id))
        .then(() => {});
    }
  }, [livePrice, alerts, userId]);

  return {
    alerts,
    activeCount: alerts.filter((a) => a.is_active).length,
    syncMode,
    triggeredBanner,
    dismissBanner: () => setTriggeredBanner(null),
    addAlert,
    removeAlert,
  };
}

export interface PlanVoteState {
  bull: number;
  bear: number;
  wait: number;
  total: number;
  myVote: 'bull' | 'bear' | 'wait' | null;
  status: 'idle' | 'live' | 'unavailable';
  submitting: boolean;
  vote: (side: 'bull' | 'bear' | 'wait') => Promise<void>;
}

export function usePlanVotes(planId: string): PlanVoteState {
  const [counts, setCounts] = useState({ bull: 0, bear: 0, wait: 0, total: 0 });
  const [myVote, setMyVote] = useState<'bull' | 'bear' | 'wait' | null>(() => {
    try {
      const v = localStorage.getItem(`tlab_vote_${planId}`);
      return v === 'bull' || v === 'bear' || v === 'wait' ? v : null;
    } catch {
      return null;
    }
  });
  const [status, setStatus] = useState<'idle' | 'live' | 'unavailable'>('idle');
  const [submitting, setSubmitting] = useState(false);

  const fnBase = functionsBaseUrl ? `${functionsBaseUrl}/plan-vote` : '';

  useEffect(() => {
    if (!planId || !fnBase) {
      setStatus('unavailable');
      return;
    }
    let stop = false;
    fetch(`${fnBase}?plan_id=${encodeURIComponent(planId)}`, { signal: AbortSignal.timeout(5000) })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (stop) return;
        if (d && d.ok) {
          setCounts({ bull: d.bull || 0, bear: d.bear || 0, wait: d.wait || 0, total: d.total || 0 });
          setStatus('live');
        } else {
          setStatus('unavailable');
        }
      })
      .catch(() => {
        if (!stop) setStatus('unavailable');
      });
    return () => {
      stop = true;
    };
  }, [planId, fnBase]);

  const vote = useCallback(
    async (side: 'bull' | 'bear' | 'wait') => {
      if (!planId) return;
      setSubmitting(true);
      try {
        if (fnBase) {
          const res = await fetch(fnBase, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ plan_id: planId, side, client_id: getOrCreateClientId() }),
            signal: AbortSignal.timeout(6000),
          });
          if (res.ok) {
            const d = await res.json();
            if (d && d.ok) {
              setCounts({ bull: d.bull || 0, bear: d.bear || 0, wait: d.wait || 0, total: d.total || 0 });
              setMyVote(side);
              setStatus('live');
              try {
                localStorage.setItem(`tlab_vote_${planId}`, side);
              } catch {
                // ignore
              }
              return;
            }
          }
        }
        // Honest fallback when edge function isn't deployed yet
        setMyVote(side);
        setStatus('unavailable');
        try {
          localStorage.setItem(`tlab_vote_${planId}`, side);
        } catch {
          // ignore
        }
      } finally {
        setSubmitting(false);
      }
    },
    [planId, fnBase]
  );

  return { ...counts, myVote, status, submitting, vote };
}
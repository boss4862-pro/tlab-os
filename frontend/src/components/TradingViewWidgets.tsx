import React, { useEffect, useRef } from 'react';

function useTradingViewEmbed(scriptSrc: string, config: Record<string, any>, deps: any[]) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.innerHTML = '';

    const wrap = document.createElement('div');
    wrap.className = 'tradingview-widget-container';
    wrap.style.width = '100%';
    wrap.style.height = '100%';

    const inner = document.createElement('div');
    inner.className = 'tradingview-widget-container__widget';
    inner.style.width = '100%';
    inner.style.height = '100%';
    wrap.appendChild(inner);

    const script = document.createElement('script');
    script.type = 'text/javascript';
    script.src = scriptSrc;
    script.async = true;
    script.innerHTML = JSON.stringify(config);
    wrap.appendChild(script);

    el.appendChild(wrap);
    return () => {
      el.innerHTML = '';
    };
  }, deps);

  return containerRef;
}

export const TvTechnicalGauge: React.FC<{
  symbol?: string;
  interval?: '5m' | '15m' | '1h' | '4h' | '1D';
  theme: 'light' | 'dark';
  height?: number;
}> = ({ symbol = 'OANDA:XAUUSD', interval = '15m', theme, height = 390 }) => {
  const ref = useTradingViewEmbed(
    'https://s3.tradingview.com/external-embedding/embed-widget-technical-analysis.js',
    {
      interval,
      width: '100%',
      isTransparent: true,
      height,
      symbol,
      showIntervalTabs: true,
      displayMode: 'single',
      locale: 'th_TH',
      colorTheme: theme,
    },
    [symbol, interval, theme, height]
  );

  return <div ref={ref} style={{ width: '100%', height }} />;
};

export const TvSuperchartWidget: React.FC<{
  symbol?: string;
  interval?: string;
  theme: 'light' | 'dark';
  height?: number;
}> = ({ symbol = 'OANDA:XAUUSD', interval = '15', theme, height = 470 }) => {
  const ref = useTradingViewEmbed(
    'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js',
    {
      autosize: true,
      symbol,
      interval,
      timezone: 'Asia/Bangkok',
      theme,
      style: '1',
      locale: 'th_TH',
      allow_symbol_change: true,
      calendar: false,
      studies: ['STD;RSI', 'STD;MACD', 'STD;VWAP'],
      support_host: 'https://www.tradingview.com',
    },
    [symbol, interval, theme]
  );

  return <div ref={ref} style={{ width: '100%', height }} />;
};

export const TvForexCrossRates: React.FC<{
  theme: 'light' | 'dark';
  height?: number;
}> = ({ theme, height = 380 }) => {
  const ref = useTradingViewEmbed(
    'https://s3.tradingview.com/external-embedding/embed-widget-forex-cross-rates.js',
    {
      width: '100%',
      height,
      currencies: ['XAU', 'USD', 'EUR', 'GBP', 'JPY', 'CHF', 'AUD', 'CAD'],
      isTransparent: true,
      colorTheme: theme,
      locale: 'th_TH',
    },
    [theme, height]
  );

  return <div ref={ref} style={{ width: '100%', height }} />;
};

export const TvEconomicCalendarWidget: React.FC<{
  theme: 'light' | 'dark';
  height?: number;
}> = ({ theme, height = 480 }) => {
  const ref = useTradingViewEmbed(
    'https://s3.tradingview.com/external-embedding/embed-widget-events.js',
    {
      colorTheme: theme,
      isTransparent: true,
      width: '100%',
      height,
      locale: 'th_TH',
      importanceFilter: '0,1',
      countryFilter: 'us,eu,gb,jp,cn,au,ch,ca',
    },
    [theme, height]
  );

  return <div ref={ref} style={{ width: '100%', height }} />;
};

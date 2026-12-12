import React from 'react';
import { MyfxbookPortfolioHub } from './myfxbook/MyfxbookPortfolioHub';

interface Props {
  livePrice?: number;
  onFirewallUpdated?: () => void;
}

export const JournalSyncWrapper: React.FC<Props> = ({ livePrice, onFirewallUpdated }) => {
  return <MyfxbookPortfolioHub livePrice={livePrice} onFirewallUpdated={onFirewallUpdated} />;
};

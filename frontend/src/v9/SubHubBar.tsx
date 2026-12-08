import React from 'react';
import { ANALYZE_SUBTABS, TOOLKIT_SUBTABS, type HubGroup, type PageKey } from '../v7/nav';

interface Props {
  group: HubGroup;
  page: PageKey;
  onNavigate: (p: PageKey) => void;
}

export const SubHubBar: React.FC<Props> = ({ group, page, onNavigate }) => {
  if (!group) return null;
  const isAnalyze = group === 'analyze';
  const tabs = isAnalyze ? ANALYZE_SUBTABS : TOOLKIT_SUBTABS;
  const active = tabs.find((t) => t.id === page) || tabs[0];

  return (
    <div className="v10-glass v10-subbar" role="navigation" aria-label={isAnalyze ? 'ศูนย์วิเคราะห์และกราฟ' : 'ศูนย์เครื่องมือและเรียนรู้'}>
      <div className="v10-subbar-tabs" role="tablist">
        {tabs.map((t) => {
          const on = t.id === page;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={on}
              className={`v10-subbar-tab ${on ? 'on' : ''}`}
              onClick={() => onNavigate(t.id)}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>
      <span className="v10-subbar-hint">{active.desc}</span>
    </div>
  );
};

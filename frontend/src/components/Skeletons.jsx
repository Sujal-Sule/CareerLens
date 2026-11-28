const SkeletonBar = ({ width = '100%', height = 14, radius = 4, style = {} }) => (
  <div
    className="skeleton-line"
    style={{
      width,
      height,
      borderRadius: radius,
      ...style
    }}
  />
);

export function DashboardSkeleton() {
  return (
    <div className="dash-page" role="status" aria-label="Loading dashboard">
      <div className="dash-header">
        <div className="dash-title-group" style={{ gap: 6 }}>
          <SkeletonBar width={190} height={24} radius={4} />
          <SkeletonBar width={240} height={14} radius={4} />
        </div>
        <div className="dash-actions">
          <SkeletonBar width={136} height={36} radius={5} />
          <SkeletonBar width={118} height={36} radius={5} />
          <SkeletonBar width={140} height={36} radius={5} />
        </div>
      </div>

      <div className="dash-workspace-shell">
        <div className="dash-metrics-strip">
          {[0, 1, 2, 3, 4].map((idx) => (
            <div key={idx} className="dash-metric-cell">
              <SkeletonBar width={82} height={10} />
              <SkeletonBar width={54} height={24} />
              <SkeletonBar width={104} height={11} />
            </div>
          ))}
        </div>

        <div className="dash-analytics-band">
          <div className="dash-analytics-cell">
            <div className="dash-band-head">
              <SkeletonBar width={135} height={15} />
              <SkeletonBar width={110} height={22} radius={4} />
            </div>
            <div className="dash-progress-stack">
              <SkeletonBar width="100%" height={8} radius={3} />
              <SkeletonBar width="100%" height={8} radius={3} />
              <SkeletonBar width="100%" height={8} radius={3} />
            </div>
          </div>

          <div className="dash-analytics-cell">
            <div className="dash-band-head">
              <SkeletonBar width={110} height={15} />
              <SkeletonBar width={58} height={13} />
            </div>
            <div className="dash-donut-layout">
              <SkeletonBar width={152} height={152} radius={999} />
              <div className="dash-donut-legend">
                <SkeletonBar width="90%" height={12} />
                <SkeletonBar width="80%" height={12} />
                <SkeletonBar width="70%" height={12} />
              </div>
            </div>
          </div>

          <div className="dash-analytics-cell">
            <div className="dash-band-head">
              <SkeletonBar width={145} height={15} />
              <SkeletonBar width={74} height={13} />
            </div>
            <div className="dash-pipe-list">
              <SkeletonBar width="94%" height={12} radius={3} />
              <SkeletonBar width="82%" height={12} radius={3} />
              <SkeletonBar width="65%" height={12} radius={3} />
              <SkeletonBar width="50%" height={12} radius={3} />
            </div>
          </div>
        </div>

        <div className="dash-split-shell">
          <div className="dash-split-main">
            <div className="dash-pane-block">
              <SkeletonBar width={170} height={16} />
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="dash-flat-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1 }}>
                    <SkeletonBar width={32} height={32} radius={4} />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                      <SkeletonBar width="55%" height={14} />
                      <SkeletonBar width="38%" height={11} />
                    </div>
                  </div>
                  <SkeletonBar width={96} height={22} radius={4} />
                </div>
              ))}
            </div>
            <div className="dash-pane-block">
              <SkeletonBar width={105} height={14} />
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <SkeletonBar width={118} height={26} radius={4} />
                <SkeletonBar width={132} height={26} radius={4} />
                <SkeletonBar width={110} height={26} radius={4} />
              </div>
            </div>
          </div>

          <div className="dash-split-rail">
            <div className="dash-pane-block">
              <SkeletonBar width={130} height={16} />
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="dash-flat-timeline-item">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <SkeletonBar width="74%" height={13} />
                    <SkeletonBar width="48%" height={10} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProfileSkeleton() {
  return (
    <div className="ws-page" role="status" aria-label="Loading profile workspace">
      <div className="ws-header">
        <div className="cl-header-copy" style={{ gap: 8 }}>
          <SkeletonBar width={130} height={11} />
          <SkeletonBar width={230} height={24} />
          <SkeletonBar width={340} height={13} />
        </div>
        <div className="cl-header-actions">
          <SkeletonBar width={240} height={44} radius={5} />
          <SkeletonBar width={130} height={36} radius={5} />
        </div>
      </div>

      <div className="ws-metrics-strip">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="ws-metric-cell">
            <SkeletonBar width={88} height={10} />
            <SkeletonBar width={52} height={24} />
            <SkeletonBar width={118} height={11} />
          </div>
        ))}
      </div>

      <div className="ws-tabs-band" style={{ paddingBlock: 6 }}>
        <div className="ws-tabs-row">
          {[82, 138, 86, 94, 102].map((w, idx) => (
            <SkeletonBar key={idx} width={w} height={28} radius={4} />
          ))}
        </div>
      </div>

      <div className="ws-split-shell profile-split">
        <div className="ws-split-secondary">
          <div className="ws-pane-block">
            <SkeletonBar width={175} height={16} />
            <SkeletonBar width="100%" height={36} radius={5} />
            <SkeletonBar width="100%" height={36} radius={5} />
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <SkeletonBar width={115} height={24} radius={4} />
              <SkeletonBar width={108} height={24} radius={4} />
              <SkeletonBar width={128} height={24} radius={4} />
            </div>
          </div>
          <div className="ws-pane-block">
            <SkeletonBar width={115} height={16} />
            {[0, 1].map((idx) => (
              <div key={idx} className="ws-flat-item" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <SkeletonBar width="58%" height={14} />
                <SkeletonBar width="42%" height={11} />
              </div>
            ))}
          </div>
          <div className="ws-pane-block">
            <SkeletonBar width={100} height={16} />
            {[0, 1].map((idx) => (
              <div key={idx} className="ws-flat-item" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <SkeletonBar width="46%" height={14} />
                <SkeletonBar width="78%" height={11} />
              </div>
            ))}
          </div>
        </div>

        <div className="ws-split-primary">
          <div className="ws-pane-block" style={{ gap: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <SkeletonBar width={190} height={18} />
              <div style={{ display: 'flex', gap: 8 }}>
                <SkeletonBar width={96} height={30} radius={5} />
                <SkeletonBar width={128} height={30} radius={5} />
              </div>
            </div>
            <SkeletonBar width="100%" height={400} radius={6} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function JobsSkeleton() {
  return (
    <div className="ws-page" role="status" aria-label="Loading job inbox">
      <div className="ws-header">
        <div className="cl-header-copy" style={{ gap: 8 }}>
          <SkeletonBar width={145} height={11} />
          <SkeletonBar width={160} height={24} />
          <SkeletonBar width={360} height={13} />
        </div>
        <div className="cl-header-actions">
          <SkeletonBar width={142} height={36} radius={5} />
        </div>
      </div>

      <div className="ws-metrics-strip">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="ws-metric-cell">
            <SkeletonBar width={95} height={10} />
            <SkeletonBar width={48} height={24} />
          </div>
        ))}
      </div>

      <div className="ws-tabs-band" style={{ paddingBlock: 6 }}>
        <div className="ws-tabs-row">
          {[80, 70, 74, 98, 66].map((w, idx) => (
            <SkeletonBar key={idx} width={w} height={28} radius={4} />
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <SkeletonBar width={132} height={30} radius={5} />
          <SkeletonBar width={115} height={30} radius={5} />
        </div>
      </div>

      <div className="ws-band">
        <div className="ws-toolbar-row">
          <SkeletonBar width="38%" height={36} radius={5} />
          <SkeletonBar width={155} height={36} radius={5} />
          <SkeletonBar width={135} height={36} radius={5} />
          <SkeletonBar width={150} height={36} radius={5} />
          <SkeletonBar width={82} height={36} radius={5} />
        </div>
      </div>

      <div className="ws-list-shell">
        {[0, 1, 2, 3, 4].map((idx) => (
          <div key={idx} className="ws-list-row">
            <div className="ws-list-row-inner">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1 }}>
                <SkeletonBar width={36} height={36} radius={4} />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                  <SkeletonBar width="36%" height={14} />
                  <SkeletonBar width="52%" height={11} />
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <SkeletonBar width={68} height={22} radius={4} />
                <SkeletonBar width={108} height={32} radius={5} />
                <SkeletonBar width={74} height={32} radius={5} />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function JobDetailSkeleton() {
  return (
    <div className="ws-page" role="status" aria-label="Loading opportunity details">
      <div className="ws-header">
        <div className="cl-header-copy" style={{ gap: 8 }}>
          <SkeletonBar width={140} height={22} radius={4} />
          <SkeletonBar width={280} height={24} />
          <SkeletonBar width={320} height={13} />
        </div>
        <div className="cl-header-actions">
          <SkeletonBar width={110} height={32} radius={5} />
          <SkeletonBar width={116} height={32} radius={5} />
          <SkeletonBar width={96} height={32} radius={5} />
          <SkeletonBar width={74} height={32} radius={5} />
        </div>
      </div>

      <div className="ws-split-shell">
        <div className="ws-split-primary">
          <div className="ws-pane-block">
            <SkeletonBar width="100%" height={190} radius={6} />
          </div>
          <div className="ws-pane-block">
            <SkeletonBar width={220} height={16} />
            <SkeletonBar width="100%" height={56} radius={6} />
            <SkeletonBar width="100%" height={56} radius={6} />
          </div>
        </div>
        <div className="ws-split-secondary">
          <div className="ws-pane-block">
            <SkeletonBar width={170} height={16} />
            <SkeletonBar width="100%" height={110} radius={6} />
          </div>
          <div className="ws-pane-block">
            <SkeletonBar width={185} height={16} />
            <SkeletonBar width="100%" height={150} radius={6} />
          </div>
        </div>
      </div>
    </div>
  );
}

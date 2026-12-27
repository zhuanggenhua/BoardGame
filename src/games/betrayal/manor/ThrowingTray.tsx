import React from 'react';

// The felt sits underneath the transparent physics canvas; hit testing stays on the projected dice.
export const ThrowingTray = React.memo(function ThrowingTray() {
  return <div className="manor-tray" aria-hidden="true">
    <div className="manor-felt">
      <svg viewBox="-130 -130 260 260" fill="none" stroke="currentColor">
        {[116,110,83,70,42,18].map(r=><circle key={r} r={r}/>)}
        {Array.from({length:48},(_,i)=><path key={i} transform={`rotate(${i*7.5})`} d={i%6?'M0-110V-105':'M0-114V-94'}/>)}
        {Array.from({length:8},(_,i)=><g key={i} transform={`rotate(${i*45})`}>
          <path d="M0-98 12-30 0-18-12-30ZM0-98V-18M0-66Q31-58 13-26M0-66Q-31-58-13-26"/>
          <path d="M0-97 8-40 0-48Z" fill="currentColor"/>
        </g>)}
        <path d="M-17 0Q0-17 17 0Q0 17-17 0ZM0-6A6 6 0 1 0 0 6A6 6 0 1 0 0-6"/>
      </svg>
    </div>
    {[0,1,2,3].map(i=><i key={i}/>)}
  </div>;
});

/* @vitest-environment happy-dom */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SettlementReader, settlementFor } from '../settlementReader';
import { EVENTS } from '../events';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
afterEach(cleanup);
const step = (id: number, playerId = '1') => ({
  id, event: { type: EVENTS.EXPLORER_MOVED, timestamp: id, payload: { playerId, logText: 'step ' + id } },
});
const names = new Map([['1', 'A']]);
const reader = (ids: number[]) => <SettlementReader entries={ids.map(id => step(id))} names={names} viewer="0" quiet={false} />;

describe('personal turn reading', () => {
  it('ignores old activity on mount and keeps the first unread result across incoming batches', () => {
    const { rerender } = render(reader([1]));
    expect(screen.queryByRole('complementary')).toBeNull();
    rerender(reader([1, 2, 3]));
    expect(screen.getByText('step 2')).toBeTruthy();
    rerender(reader([3, 4, 5]));
    expect(screen.getByTestId('betrayal-settlements')).toHaveAttribute('data-count', '4');
    fireEvent.click(screen.getByTestId('betrayal-settlement-next'));
    expect(screen.getByText('step 3')).toBeTruthy();
    fireEvent.click(screen.getByText('study.catchUp'));
    expect(screen.queryByRole('complementary')).toBeNull();
  });
  it('drops pending messages when the event stream is rewound', () => {
    const {rerender} = render(reader([1]));
    rerender(reader([1, 2]));
    expect(screen.getByText('step 2')).toBeTruthy();
    rerender(reader([1]));
    expect(screen.queryByRole('complementary')).toBeNull();
  });
  it('excludes self, private choices, and acknowledgement commands', () => {
    expect(settlementFor(step(1,'0'), '0')).toBeNull();
    for (const type of [EVENTS.POSSESSION_TRADE_REQUESTED, EVENTS.RECENT_ROLL_ACKNOWLEDGED]) {
      expect(settlementFor({id:1, event:{ ...step(1).event, type }}, '0')).toBeNull();
    }
  });
});

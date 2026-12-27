import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DiscoveryCard } from '../discoveryCard';
import { resolvePossessionAtlasVisual } from '../possessionAtlas';

afterEach(cleanup);

it('卡牌揭示只在原画已加载且沉底动画结束后展示下一张', () => {
    const next = vi.fn();
    const card = (id: string, name: string, step: number) =>
        <DiscoveryCard step={step} presentationId="search" testId="face" locale="zh-CN"
            alt={name} visual={resolvePossessionAtlasVisual({id, name, kind:'item'})!}
            onBuried={step === 1 ? next : undefined} />;
    const ui = render(card('camera','魔法相机',1));
    const image = () => ui.getByTestId('face').querySelector('img')!;
    const finish = (name: string) => {
        const event = new Event('animationend', {bubbles:true});
        Object.defineProperty(event, 'animationName', {value:name});
        fireEvent(ui.getByTestId('face').parentElement!, event);
    };
    const first = image();
    expect(first.src).toContain('item-front-atlas');
    finish('discovery-bury');
    expect(next).not.toHaveBeenCalled();
    fireEvent.load(first);
    finish('discovery-turn');
    expect(next).not.toHaveBeenCalled();
    finish('discovery-bury');
    expect(next).toHaveBeenCalledTimes(1);
    ui.rerender(card('gun','枪',2));
    expect(image()).toBe(first);
    expect(image().alt).toBe('枪');
    expect(ui.getByTestId('face')).toHaveAttribute('data-atlas-frame-index', '12');
    finish('discovery-bury');
    expect(next).toHaveBeenCalledTimes(1);
});

it('卡牌揭示在图集候选全部失效后保留牌名并允许继续沉底', () => {
    const ui = render(<DiscoveryCard step={1} testId="face" locale="zh-CN" alt="魔法相机"
        visual={resolvePossessionAtlasVisual({id:'camera',name:'魔法相机',kind:'item'})!}
        onBuried={vi.fn()} />);
    const frame = ui.getByTestId('face');
    for (let candidate=0; candidate<12; candidate++) {
        const img = frame.querySelector('img');
        if (!img) break;
        fireEvent.error(img);
    }
    expect(frame.querySelector('img')).toBeNull();
    expect(frame).toHaveTextContent('魔法相机');
    expect(frame.parentElement).toHaveAttribute('data-loaded','true');
});

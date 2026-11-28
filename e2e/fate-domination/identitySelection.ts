import type { Page } from '@playwright/test';

/** 仅驱动正式选角页面的真实候选与类型切换，不写运行时状态。 */
export async function chooseFateIdentity(page:Page,kind:'master'|'servant',id:string){
    await page.getByRole('tab',{name:kind==='master'?'御主':'从者',exact:true}).click();
    await page.getByTestId(`fate-setup-${kind}-${id}`).click();
}

/** 等待当前从者身份牌与三张技能资料真实解码，再采集选角画面。 */
export async function waitForFateServantReferences(page:Page){
    const shelf = page.getByTestId('fate-identity-references');
    await shelf.locator('img').first().waitFor({ state: 'visible' });
    await page.waitForFunction(() => {
        const images = [...document.querySelectorAll<HTMLImageElement>('[data-testid="fate-identity-references"] img')];
        return images.length === 4 && images.every(image => image.complete && image.naturalWidth > 1);
    }, undefined, { timeout: 45000 });
    await shelf.locator('img').evaluateAll(images => Promise.all(images.map(image => (image as HTMLImageElement).decode())));
}

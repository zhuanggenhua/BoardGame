// 全部采用屏幕 CSS 像素。手牌外层包含给悬停抬牌预留的空白，只测量实际牌行。
const obstacles = '.qh-bar,.qh-hand:not(:empty),.qh-wheel,.qh-korea,.qh-pile,.qh-watch,.qh-decision,.qh-dispatch,.qh-orders[data-aftermath]';
export function readCampaignObstacles() {
    return Array.from(document.querySelectorAll<HTMLElement>('.qh-campaign :is(' + obstacles + '),[data-testid=fab-menu],[data-testid=debug-toggle]'),
        node => ({node, rect: node.getBoundingClientRect()}))
        .filter(({rect}) => rect.width > 0 && rect.height > 0);
}

export function campaignFocusFrame(map: DOMRect, hud: ReturnType<typeof readCampaignObstacles>, reserveSides: boolean) {
    let left = Math.max(0, map.left);
    let right = Math.min(window.innerWidth, map.right);
    let top = Math.max(0, map.top);
    let bottom = Math.min(window.innerHeight, map.bottom);
    // 镜头中心通道只扣除横跨中心的操作栏，角落轮盘不应挤掉整行地图。
    const center = (left + right) / 2;
    for (const {node, rect} of hud) {
        if (reserveSides && node.matches('.qh-wheel,.qh-decision,.qh-dispatch,.qh-orders[data-aftermath]')) {
            if (rect.right < center) left = Math.max(left, rect.right);
            if (rect.left > center) right = Math.min(right, rect.left);
        }
        if (!node.matches('.qh-bar,.qh-hand,.qh-watch')) continue;
        if (rect.left > center || rect.right < center) continue;
        if (rect.top < window.innerHeight * .25) top = Math.max(top, rect.bottom);
        if (rect.bottom > window.innerHeight * .75) bottom = Math.min(bottom, rect.top);
    }
    return {left: left - map.left, top: top - map.top, width: right - left, height: bottom - top};
}

export function updateCampaignLabelVisibility(root: HTMLElement, priority: Set<string>) {
    const hud = readCampaignObstacles();
    const guide = document.querySelector<HTMLElement>('[data-tutorial-layout]');
    if (guide) hud.push({node: guide, rect: guide.getBoundingClientRect()});
    const changes = Array.from(root.querySelectorAll<HTMLElement>('[data-qh-label]'), node => {
        const r = node.getBoundingClientRect();
        const covered = !priority.has(node.dataset.qhLabel ?? '') &&
            (r.left < 0 || r.top < 0 || r.right > window.innerWidth || r.bottom > window.innerHeight ||
                hud.some(({rect}) => r.right > rect.left && r.left < rect.right && r.bottom > rect.top && r.top < rect.bottom));
        return {node, covered};
    });
    for (const {node, covered} of changes) node.toggleAttribute('data-hud-covered', covered);
}

import { useEffect, useLayoutEffect, useMemo, useState, type ComponentProps } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, useIsPresent } from 'framer-motion';
import { useLocation } from 'react-router-dom';
import { useModalStack } from '../../contexts/ModalStackContext';
import { UI_Z_INDEX } from '../../core';

// 默认起始层级，需覆盖常规页面元素且低于教程层
const DEFAULT_Z_INDEX = UI_Z_INDEX.modalRoot;

const ModalStackEntry = ({
    entry,
    isTop,
    index,
    closeModal,
    exiting = false,
}: {
    entry: ReturnType<typeof useModalStack>['stack'][number];
    isTop: boolean;
    index: number;
    closeModal: (id: string) => void;
    exiting?: boolean;
}) => {
    const present = !exiting;
    const zIndex = entry.zIndex ?? DEFAULT_Z_INDEX + index * 10;
    const pointerEvents = isTop && present
        ? (entry.allowPointerThrough ? 'none' : 'auto')
        : 'none';

    return (
        <div
            className="fixed inset-0"
            inert={!present}
            aria-hidden={!present || undefined}
            data-modal-exiting={!present || undefined}
            style={{ zIndex, pointerEvents }}
        >
            <div className={entry.allowPointerThrough ? 'pointer-events-auto' : undefined}>
                {entry.render({
                    close: () => closeModal(entry.id),
                    closeOnBackdrop: entry.closeOnBackdrop ?? true,
                })}
            </div>
        </div>
    );
};

const AnimatedModalStackEntry = (props: ComponentProps<typeof ModalStackEntry>) => {
    const present = useIsPresent();
    return <ModalStackEntry {...props} exiting={!present} />;
};

export const ModalStackRoot = () => {
    const { stack, closeTop, closeModal, closeAll } = useModalStack();
    const location = useLocation();
    const [prevPathname, setPrevPathname] = useState(location.pathname);
    const [pendingClearPathname, setPendingClearPathname] = useState<string | null>(null);
    if (prevPathname !== location.pathname) {
        setPrevPathname(location.pathname);
        setPendingClearPathname(stack.length > 0 ? location.pathname : null);
    } else if (pendingClearPathname !== null && stack.length === 0) {
        setPendingClearPathname(null);
    }
    // pathname 切换首帧先屏蔽旧栈内容，避免新路由的 AnimatePresence 挂载并播放旧弹窗退场动画
    const visibleStack = pendingClearPathname === location.pathname ? [] : stack;

    useLayoutEffect(() => {
        if (pendingClearPathname !== location.pathname) {
            return;
        }
        closeAll({ skipOnClose: true });
        // 仅在真正离开当前 pathname 时清空弹窗。
        // Home 页的 ?game=xxx 是同一路径下的 URL 驱动详情弹窗，
        // 若跟随 location.key（含 search 变化）一起清空，会把刚根据 search 打开的弹窗立刻关掉。
    }, [closeAll, location.pathname, pendingClearPathname]);

    // 栈顶条目决定交互与退出键行为
    const topEntry = visibleStack[visibleStack.length - 1];

    // 统一渲染到模态根节点，避免被父容器裁切
    const portalRoot = useMemo(() => {
        if (typeof document === 'undefined') return null;
        return document.getElementById('modal-root');
    }, []);

    // 默认按退出键关闭栈顶（可由条目关闭）
    useEffect(() => {
        if (!topEntry) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            if (topEntry.closeOnEsc === false) return;
            event.stopPropagation();
            closeTop();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [closeTop, topEntry]);

    const isLocked = visibleStack.length > 0;

    // 真正的文档操作副作用
    useEffect(() => {
        if (typeof document === 'undefined') return;

        if (!isLocked) {
            document.body.style.overflow = '';
            return;
        };

        document.body.style.overflow = 'hidden';

        // 不需要清理函数，因为我们依靠锁定状态转换来恢复
    }, [isLocked]);

    if (!portalRoot) return null;

    return createPortal(
        // 传送门容器必须显式层级，否则处于自动层会被页面正层级覆盖
        <div className="fixed inset-0 pointer-events-none" style={{ zIndex: DEFAULT_Z_INDEX }}>
                {visibleStack.map((entry, index) => entry.animateExit ? null : (
                    <ModalStackEntry
                        key={entry.id}
                        entry={entry}
                        isTop={index === visibleStack.length - 1}
                        index={index}
                        closeModal={closeModal}
                    />
                ))}
                <AnimatePresence key={location.pathname} initial={false}>
                    {visibleStack.map((entry, index) => entry.animateExit ? <AnimatedModalStackEntry
                        key={entry.id} entry={entry} isTop={index === visibleStack.length - 1}
                        index={index} closeModal={closeModal}
                    /> : null)}
                </AnimatePresence>
        </div>,
        portalRoot
    );
};

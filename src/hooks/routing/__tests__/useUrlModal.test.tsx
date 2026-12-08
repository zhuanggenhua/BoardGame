/* @vitest-environment happy-dom */

import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ModalStackProvider, useModalStack } from '../../../contexts/ModalStackContext';
import { useUrlModal } from '../useUrlModal';
import { lazy, StrictMode, Suspense, useEffect, useState } from 'react';

const ModalProbe = ({ reopenNonce, enabled = true }: { reopenNonce: number; enabled?: boolean }) => {
    useUrlModal({
        paramKey: 'game',
        reopenNonce,
        enabled,
        getModalConfig: (gameId) => ({
            render: () => <div data-testid="url-modal">{gameId}</div>,
        }),
    });

    return null;
};

const StackProbe = () => {
    const { stack, closeTop } = useModalStack();
    const location = useLocation();
    return (
        <div>
            <span data-testid="modal-count">{stack.length}</span>
            <span data-testid="location-search">{location.search}</span>
            <button type="button" onClick={closeTop}>
                close top
            </button>
        </div>
    );
};

const Harness = () => {
    const [reopenNonce, setReopenNonce] = useState(0);
    return (
        <MemoryRouter initialEntries={['/?homeStyle=classic&game=dicethrone']}>
            <ModalStackProvider>
                <ModalProbe reopenNonce={reopenNonce} />
                <StackProbe />
                <button type="button" onClick={() => setReopenNonce((value) => value + 1)}>
                    reopen
                </button>
            </ModalStackProvider>
        </MemoryRouter>
    );
};

const InitialReopenHarness = () => {
    const [nonce, setNonce] = useState(0);
    useEffect(() => { setNonce(value => value + 1); }, []);
    return <MemoryRouter initialEntries={['/?game=dicethrone']}><ModalStackProvider>
        <ModalProbe reopenNonce={nonce} /><StackProbe />
    </ModalStackProvider></MemoryRouter>;
};

describe('useUrlModal', () => {
    afterEach(() => {
        cleanup();
    });

    it('弹窗内容准备完成前不打开，完成后只打开一次并可关闭', async () => {
        const PendingHarness = () => {
            const [ready, setReady] = useState(false);
            const [nonce, setNonce] = useState(0);
            useEffect(() => { setNonce(1); }, []);
            return <MemoryRouter initialEntries={['/?game=dicethrone']}><ModalStackProvider>
                <ModalProbe enabled={ready} reopenNonce={nonce} /><StackProbe />
                <button onClick={() => setReady(true)}>ready</button>
            </ModalStackProvider></MemoryRouter>;
        };
        render(<PendingHarness />);
        expect(screen.getByTestId('modal-count')).toHaveTextContent('0');
        await act(async () => { screen.getByRole('button', { name: 'ready' }).click(); });
        await waitFor(() => expect(screen.getByTestId('modal-count')).toHaveTextContent('1'));
        await act(async () => { screen.getByRole('button', { name: 'close top' }).click(); });
        await waitFor(() => expect(screen.getByTestId('modal-count')).toHaveTextContent('0'));
    });

    it('首页初始带游戏参数并触发重开时只留下一个弹窗', async () => {
        render(<StrictMode><InitialReopenHarness /></StrictMode>);
        await waitFor(() => expect(screen.getByTestId('modal-count')).toHaveTextContent('1'));
        await act(async () => { screen.getByRole('button', { name: 'close top' }).click(); });
        await waitFor(() => expect(screen.getByTestId('modal-count')).toHaveTextContent('0'));
    });

    it('重复执行挂载 effect 后只保留一个详情，关闭后不留旧层', async () => {
        render(<StrictMode><Harness /></StrictMode>);
        await waitFor(() => expect(screen.getByTestId('modal-count')).toHaveTextContent('1'));
        await act(async () => { screen.getByRole('button', { name: 'close top' }).click(); });
        await waitFor(() => {
            expect(screen.getByTestId('modal-count')).toHaveTextContent('0');
            expect(screen.getByTestId('location-search')).not.toHaveTextContent('game=dicethrone');
        });
    });

    it('程序化重开 URL 弹窗时不应清理当前 game 查询参数', async () => {
        render(<Harness />);

        await waitFor(() => {
            expect(screen.getByTestId('modal-count')).toHaveTextContent('1');
        });

        await act(async () => {
            screen.getByRole('button', { name: 'reopen' }).click();
        });

        await waitFor(() => {
            expect(screen.getByTestId('modal-count')).toHaveTextContent('1');
            expect(screen.getByTestId('location-search')).toHaveTextContent('homeStyle=classic');
            expect(screen.getByTestId('location-search')).toHaveTextContent('game=dicethrone');
        });
    });

    it('用户主动关闭 URL 弹窗时仍应清理 game 查询参数并保留其他参数', async () => {
        render(<Harness />);

        await waitFor(() => {
            expect(screen.getByTestId('modal-count')).toHaveTextContent('1');
        });

        await act(async () => {
            screen.getByRole('button', { name: 'close top' }).click();
        });

        await waitFor(() => {
            expect(screen.getByTestId('modal-count')).toHaveTextContent('0');
            expect(screen.getByTestId('location-search')).toHaveTextContent('homeStyle=classic');
            expect(screen.getByTestId('location-search')).not.toHaveTextContent('game=dicethrone');
        });
    });

    it('建房后关闭详情并进入对局时，延迟关闭回调不会退回首页', async () => {
        const NavigateFromDetails = () => {
            const navigate = useNavigate();
            const location = useLocation();
            const { closeTop, stack } = useModalStack();
            const modal = useUrlModal({
                paramKey: 'game',
                getModalConfig: () => ({ render: () => <div>游戏详情</div> }),
            });
            return <>
                <span data-testid="pathname">{location.pathname}</span>
                <span data-testid="modal-count">{stack.length}</span>
                <button onClick={() => {
                    modal.navigateAwayRef.current();
                    closeTop();
                    navigate('/play/fate-domination/match/test-room?playerID=0');
                }}>进入对局</button>
            </>;
        };
        render(<MemoryRouter initialEntries={['/?game=fate-domination']}><ModalStackProvider>
            <NavigateFromDetails />
        </ModalStackProvider></MemoryRouter>);
        await waitFor(() => expect(screen.getByTestId('modal-count')).toHaveTextContent('1'));
        await act(async () => { screen.getByRole('button', { name: '进入对局' }).click(); });
        await waitFor(() => expect(screen.getByTestId('pathname')).toHaveTextContent('/play/fate-domination/match/test-room'));
    });

    it('目标路由懒加载挂起期间关闭并跳转时，源页面不会在原路由重新打开弹窗', async () => {
        let resolveLazyRoute: ((value: { default: () => JSX.Element }) => void) | null = null;
        const LazyPlayPage = lazy(
            () =>
                new Promise<{ default: () => JSX.Element }>((resolve) => {
                    resolveLazyRoute = resolve;
                }),
        );
        const portalRoot = document.createElement('div');
        portalRoot.id = 'modal-root';
        document.body.appendChild(portalRoot);
        const openEvents: number[] = [];

        const HomeWithModal = () => {
            const navigate = useNavigate();
            const { closeTop, stack } = useModalStack();
            const modal = useUrlModal({
                paramKey: 'game',
                getModalConfig: (gameId) => ({
                    render: () => <div data-testid="details-render">{gameId}</div>,
                }),
            });
            useEffect(() => {
                if (stack.length > 0) {
                    openEvents.push(stack.length);
                }
            }, [stack.length]);
            return (
                <div>
                    <span data-testid="home-mounted">home</span>
                    <span data-testid="modal-count">{stack.length}</span>
                    <button
                        type="button"
                        onClick={() => {
                            modal.navigateAwayRef.current();
                            closeTop();
                            navigate('/play/dicethrone/local');
                        }}
                    >
                        开始本地对局
                    </button>
                </div>
            );
        };

        try {
            render(
                <MemoryRouter initialEntries={['/?game=dicethrone']}>
                    <ModalStackProvider>
                        <Suspense fallback={<div data-testid="route-loading">loading</div>}>
                            <Routes>
                                <Route path="/" element={<HomeWithModal />} />
                                <Route path="/play/dicethrone/local" element={<LazyPlayPage />} />
                            </Routes>
                        </Suspense>
                    </ModalStackProvider>
                </MemoryRouter>,
            );

            await waitFor(() => expect(screen.getByTestId('modal-count')).toHaveTextContent('1'));
            const openCountBeforeNavigate = openEvents.length;

            await act(async () => {
                screen.getByRole('button', { name: '开始本地对局' }).click();
            });

            // 目标路由懒加载挂起：React Router transition 期间 Home 仍挂载，但弹窗不会被重开
            expect(screen.getByTestId('home-mounted')).toBeInTheDocument();
            expect(screen.getByTestId('modal-count')).toHaveTextContent('0');
            expect(openEvents.length).toBe(openCountBeforeNavigate);

            await act(async () => {
                resolveLazyRoute?.({
                    default: () => <div data-testid="play-page">对局页</div>,
                });
            });

            await waitFor(() => expect(screen.getByTestId('play-page')).toBeInTheDocument());
            expect(openEvents.length).toBe(openCountBeforeNavigate);
        } finally {
            portalRoot.remove();
        }
    });

    it('同路由跳转清掉参数后，再次返回该参数仍可正常打开弹窗', async () => {
        const HomeWithSelfLinks = () => {
            const navigate = useNavigate();
            const { closeTop, stack } = useModalStack();
            const modal = useUrlModal({
                paramKey: 'game',
                getModalConfig: (gameId) => ({
                    render: () => <div data-testid="url-modal">{gameId}</div>,
                }),
            });
            return (
                <div>
                    <span data-testid="modal-count">{stack.length}</span>
                    <button
                        type="button"
                        onClick={() => {
                            modal.navigateAwayRef.current();
                            closeTop();
                            navigate('/?section=profile');
                        }}
                    >
                        去个人中心
                    </button>
                    <button type="button" onClick={() => navigate('/?game=dicethrone')}>
                        重新打开详情
                    </button>
                </div>
            );
        };

        render(
            <MemoryRouter initialEntries={['/?game=dicethrone']}>
                <ModalStackProvider>
                    <HomeWithSelfLinks />
                </ModalStackProvider>
            </MemoryRouter>,
        );

        await waitFor(() => expect(screen.getByTestId('modal-count')).toHaveTextContent('1'));

        await act(async () => {
            screen.getByRole('button', { name: '去个人中心' }).click();
        });
        await waitFor(() => expect(screen.getByTestId('modal-count')).toHaveTextContent('0'));

        await act(async () => {
            screen.getByRole('button', { name: '重新打开详情' }).click();
        });
        await waitFor(() => expect(screen.getByTestId('modal-count')).toHaveTextContent('1'));
    });
});

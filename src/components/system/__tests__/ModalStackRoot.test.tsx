/* @vitest-environment happy-dom */

import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ModalStackProvider, useModalStack } from '../../../contexts/ModalStackContext';
import { ModalStackRoot } from '../ModalStackRoot';

const ModalHarness = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { openModal, closeAll, stack } = useModalStack();

    return (
        <div>
            <span data-testid="pathname">{location.pathname}</span>
            <span data-testid="search">{location.search}</span>
            <span data-testid="stack-count">{stack.length}</span>
            <button
                type="button"
                onClick={() => {
                    openModal({
                        id: 'animated-modal',
                        animateExit: true,
                        render: ({ close }) => (
                            <motion.div
                                data-testid="animated-modal-body"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.2 }}
                            >
                                <button type="button" onClick={close}>
                                    关闭当前弹窗
                                </button>
                            </motion.div>
                        ),
                    });
                }}
            >
                打开动画弹窗
            </button>
            <button type="button" onClick={() => navigate('/play/dicethrone/local')}>
                跳转对局路由
            </button>
            <button type="button" onClick={() => navigate('/?game=smashup')}>
                同路由改参数
            </button>
            <button type="button" onClick={() => closeAll({ skipOnClose: true })}>
                手动清空
            </button>
        </div>
    );
};

describe('ModalStackRoot', () => {
    beforeEach(() => {
        const portalRoot = document.createElement('div');
        portalRoot.id = 'modal-root';
        document.body.appendChild(portalRoot);
    });

    afterEach(() => {
        cleanup();
        document.getElementById('modal-root')?.remove();
        document.body.style.overflow = '';
    });

    it('同路由关闭带 animateExit 的弹窗时保留退场节点并标记 data-modal-exiting', async () => {
        render(
            <MemoryRouter initialEntries={['/?game=dicethrone']}>
                <ModalStackProvider>
                    <ModalHarness />
                    <ModalStackRoot />
                </ModalStackProvider>
            </MemoryRouter>,
        );

        await act(async () => {
            screen.getByRole('button', { name: '打开动画弹窗' }).click();
        });

        expect(screen.getByTestId('animated-modal-body')).toBeInTheDocument();

        await act(async () => {
            screen.getByRole('button', { name: '关闭当前弹窗' }).click();
        });

        await waitFor(() => {
            expect(screen.getByTestId('stack-count')).toHaveTextContent('0');
        });
        const exitingWrapper = document.querySelector('[data-modal-exiting="true"]');
        expect(exitingWrapper).not.toBeNull();
        expect(screen.getByTestId('animated-modal-body')).toBeInTheDocument();
    });

    it('跨路由跳转时立即清空旧弹窗，不会在新路由挂载退场动画节点', async () => {
        render(
            <MemoryRouter initialEntries={['/?game=dicethrone']}>
                <ModalStackProvider>
                    <ModalHarness />
                    <ModalStackRoot />
                </ModalStackProvider>
            </MemoryRouter>,
        );

        await act(async () => {
            screen.getByRole('button', { name: '打开动画弹窗' }).click();
        });
        expect(screen.getByTestId('animated-modal-body')).toBeInTheDocument();

        await act(async () => {
            screen.getByRole('button', { name: '跳转对局路由' }).click();
        });

        await waitFor(() => {
            expect(screen.getByTestId('pathname')).toHaveTextContent('/play/dicethrone/local');
            expect(screen.getByTestId('stack-count')).toHaveTextContent('0');
        });
        expect(document.querySelector('[data-modal-exiting="true"]')).toBeNull();
        expect(screen.queryByTestId('animated-modal-body')).toBeNull();
        expect(document.body.style.overflow).toBe('');
    });

    it('同路径下仅变更 search 参数时不清空已打开弹窗', async () => {
        render(
            <MemoryRouter initialEntries={['/?game=dicethrone']}>
                <ModalStackProvider>
                    <ModalHarness />
                    <ModalStackRoot />
                </ModalStackProvider>
            </MemoryRouter>,
        );

        await act(async () => {
            screen.getByRole('button', { name: '打开动画弹窗' }).click();
        });
        expect(screen.getByTestId('stack-count')).toHaveTextContent('1');

        await act(async () => {
            screen.getByRole('button', { name: '同路由改参数' }).click();
        });

        await waitFor(() => {
            expect(screen.getByTestId('search')).toHaveTextContent('?game=smashup');
        });
        expect(screen.getByTestId('stack-count')).toHaveTextContent('1');
        expect(screen.getByTestId('animated-modal-body')).toBeInTheDocument();
    });
});

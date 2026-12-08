import { PlatformButton } from '../common/ui';
import { PLATFORM_POP_SPRING } from '../common/ui/motion';
import { motion, useReducedMotion } from 'framer-motion';
import { useState } from 'react';
import { ThumbsUp } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { getGameLikes, setGameLike } from '../../api/game-likes';

/** 复用全局点赞查询缓存，使首页卡片与详情弹窗保持实时同步。 */
export function PlatformLikeButton({ gameId, title, onRequireLogin }: { gameId: string; title: string; onRequireLogin?: () => void }) {
    const { user, token } = useAuth();
    const reduced = useReducedMotion();
    const toast = useToast();
    const queryClient = useQueryClient();
    const [pending, setPending] = useState(false);
    const likes = useQuery({
        queryKey: ['game-likes', user?.id ?? null],
        queryFn: () => getGameLikes(token),
        staleTime: 30_000,
    });
    const count = likes.data?.counts[gameId] ?? 0;
    const liked = Boolean(likes.data?.liked.includes(gameId));

    const handleClick = () => {
        if (!token) {
            if (onRequireLogin) onRequireLogin();
            else toast.error('请先登录后再点赞');
            return;
        }
        if (pending) return;
        setPending(true);
        void setGameLike(token, gameId, !liked)
            .then(() => queryClient.invalidateQueries({ queryKey: ['game-likes'] }))
            .catch(error => toast.error(error instanceof Error ? error.message : '点赞失败'))
            .finally(() => setPending(false));
    };

    return <PlatformButton variant="surface"
        type="button"
        className="platform-details-like"
        aria-pressed={liked}
        disabled={pending}
        aria-label={`${liked ? '取消点赞' : '点赞'}：${title}（${count}）`}
        onClick={handleClick}
    >
        <motion.span
            className="inline-flex items-center"
            initial={false}
            animate={reduced ? undefined : liked ? { scale: [1, 1.3, 0.92, 1], rotate: [0, -8, 4, 0] } : { scale: 1, rotate: 0 }}
            transition={PLATFORM_POP_SPRING}
        >
            <ThumbsUp size={15} aria-hidden="true" />
        </motion.span>
        <span className="platform-details-like-count">{count}</span>
    </PlatformButton>;
}

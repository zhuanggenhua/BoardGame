import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

export function PdfRulesViewer({ url }: { url: string }) {
    const [document, setDocument] = useState<PDFDocumentProxy>();
    const [page, setPage] = useState(1);
    const [zoom, setZoom] = useState(1);
    const [error, setError] = useState(false);
    const canvas = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
        let disposed = false;
        let task: { destroy: () => Promise<void> } | undefined;
        void import('pdfjs-dist').then(pdfjs => {
            pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
            const loading = pdfjs.getDocument({ url });
            task = loading;
            return loading.promise;
        }).then(result => { if (!disposed) setDocument(result); }).catch(reason => { if (!disposed) { console.error('PDF 规则加载失败', reason); setError(true); } });
        return () => { disposed = true; void task?.destroy(); };
    }, [url]);
    useEffect(() => {
        if (!document || !canvas.current) return;
        let disposed = false;
        let render: { cancel: () => void } | undefined;
        void document.getPage(page).then(pdfPage => {
            if (disposed || !canvas.current) return;
            const target = canvas.current;
            const originalWidth = pdfPage.getViewport({ scale: 1 }).width;
            const availableWidth = Math.max(200, (target.parentElement?.clientWidth ?? 900) - 24);
            const viewport = pdfPage.getViewport({ scale: zoom * Math.min(1.5, availableWidth / originalWidth) });
            const pixelRatio = Math.min(2, window.devicePixelRatio || 1);
            target.removeAttribute('data-rendered');
            target.width = Math.ceil(viewport.width * pixelRatio); target.height = Math.ceil(viewport.height * pixelRatio);
            target.style.width = `${viewport.width}px`; target.style.height = `${viewport.height}px`;
            render = pdfPage.render({ canvas: target, viewport, transform: pixelRatio === 1 ? undefined : [pixelRatio, 0, 0, pixelRatio, 0, 0] });
            return (render as ReturnType<typeof pdfPage.render>).promise.then(() => { if (!disposed) target.dataset.rendered = 'true'; });
        }).catch(reason => { if (!disposed) { console.error('PDF 规则渲染失败', reason); setError(true); } });
        return () => { disposed = true; render?.cancel(); };
    }, [document, page, zoom]);
    return <><nav className="rules-pdf-tools" aria-label="PDF 阅读操作">
        <button type="button" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>上一页</button>
        <span>第 {page} / {document?.numPages ?? '…'} 页</span>
        <button type="button" disabled={!document || page >= document.numPages} onClick={() => setPage(value => value + 1)}>下一页</button>
        <button type="button" disabled={zoom <= .6} onClick={() => setZoom(value => Math.max(.6, value - .2))}>缩小</button>
        <button type="button" disabled={zoom >= 2} onClick={() => setZoom(value => Math.min(2, value + .2))}>放大</button>
    </nav><div className="rules-pdf-page">{error ? <p role="alert">PDF 加载失败，请检查文件后重试。</p> : <canvas ref={canvas} aria-label={`PDF 第 ${page} 页`} />}</div></>;
}

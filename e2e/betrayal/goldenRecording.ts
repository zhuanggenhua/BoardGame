import type { Page } from '@playwright/test';
import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { recordPointer } from '../framework/recordPointer';

// Record only the page's own mix. Never access a microphone or desktop output.
export async function attachGoldenSound(page: Page, dir: string, id: string) {
    await page.exposeFunction('saveGoldenAudio', (data: string) =>
        appendFileSync(join(dir, id + '.webm'), Buffer.from(data, 'base64')));
    await page.addInitScript(() => {
        localStorage.setItem('audio_bgm_volume', '0');
        const mix = new AudioContext();
        const out = mix.createMediaStreamDestination();
        const recorder = new MediaRecorder(out.stream, { mimeType: 'audio/webm;codecs=opus' });
        const host = window as Window & { saveGoldenAudio(data: string): Promise<void> };
        let writes = Promise.resolve();
        recorder.ondataavailable = ({data}) => {
            writes = writes.then(async () => {
                const bytes = new Uint8Array(await data.arrayBuffer());
                let str = '';
                for (let i = 0; i < bytes.length; i += 8192) str += String.fromCharCode(...bytes.subarray(i, i + 8192));
                await host.saveGoldenAudio(btoa(str));
            });
        };
        const connect = AudioNode.prototype.connect;
        const sinks = new Map<BaseAudioContext, MediaStreamAudioDestinationNode>();
        AudioNode.prototype.connect = function(this: AudioNode, to: AudioNode | AudioParam, ...args: number[]) {
            if (this.context !== mix && this.context instanceof AudioContext && to === this.context.destination) {
                if (!sinks.has(this.context)) {
                    const sink = this.context.createMediaStreamDestination();
                    sinks.set(this.context, sink);
                    const ctx = this.context;
                    let source = mix.createMediaStreamSource(sink.stream);
                    source.connect(out);
                    // Howler suspends idle contexts during long cinematics. Reopen
                    // the recording bridge when the game resumes its own context.
                    ctx.addEventListener('statechange', () => {
                        source.disconnect();
                        if (ctx.state === 'running') {
                            source = mix.createMediaStreamSource(sink.stream);
                            source.connect(out);
                        }
                    });
                }
                Reflect.apply(connect, this, [sinks.get(this.context), ...args]);
            }
            return Reflect.apply(connect, this, [to, ...args]);
        } as typeof connect;
        const seen = new WeakSet<HTMLMediaElement>();
        document.addEventListener('playing', event => {
            const video = event.target;
            if (!(video instanceof HTMLVideoElement) || seen.has(video) || video.muted) return;
            seen.add(video);
            const stream = (video as HTMLVideoElement & { captureStream(): MediaStream }).captureStream();
            if (stream.getAudioTracks().length) mix.createMediaStreamSource(stream).connect(out);
        }, true);
        Object.assign(window, {
            startGolden: async () => { await mix.resume(); recorder.start(1000); return Date.now(); },
            stopGolden: () => new Promise<void>(resolve => {
                recorder.onstop = () => writes.then(resolve);
                recorder.stop();
            }),
        });
    });
}

export async function recordGoldenPage(page: Page, dir: string, id: string) {
    const session = await page.context().newCDPSession(page);
    const stopPointer = await recordPointer(page);
    const start = await page.evaluate(() => (window as Window & { startGolden(): Promise<number> }).startGolden());
    writeFileSync(join(dir, id + '-start.txt'), String(start));
    let index = 0;
    let previous = 0;
    session.on('Page.screencastFrame', ({data, metadata, sessionId}) => {
        const timestamp = Math.round((metadata.timestamp ?? Date.now() / 1000) * 1000);
        if (timestamp - previous < 30) {
            void session.send('Page.screencastFrameAck', {sessionId}).catch(() => {});
            return;
        }
        previous = timestamp;
        const name = id + '-' + timestamp + '-' + index++ + '.jpg';
        writeFileSync(join(dir, name), Buffer.from(data, 'base64'));
        void session.send('Page.screencastFrameAck', {sessionId}).catch(() => {});
    });
    await session.send('Page.startScreencast', {format: 'jpeg', quality: 89, maxWidth: 1600, maxHeight: 900});
    return async () => {
        await session.send('Page.stopScreencast');
        const inputs = await stopPointer();
        writeFileSync(join(dir, id + '-inputs.json'), JSON.stringify(inputs));
        await page.evaluate(() => (window as Window & { stopGolden(): Promise<void> }).stopGolden());
        await session.detach();
        return inputs;
    };
}

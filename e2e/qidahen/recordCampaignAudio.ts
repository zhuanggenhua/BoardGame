import { writeFileSync } from 'node:fs';
import { expect, type BrowserContext, type Page, type TestInfo } from '@playwright/test';

type SoundRun = {
    startedAt: number;
    sounds: { at: number; duration: number; phase?: string; state?: string }[];
    finish?: () => Promise<string>;
};

declare global {
    interface Window {
        qidahenRecording?: SoundRun;
    }
}

/** 测试上下文单独录制来自网页的 Web Audio 主输出。保留正常输出路径，不采集系统声音或话筒。 */
export async function recordCampaignAudio(context: BrowserContext) {
    await context.addInitScript(() => {
        localStorage.setItem('audio_muted', 'false');
        localStorage.setItem('audio_master_volume', '0.75');
        localStorage.setItem('audio_sfx_volume', '0.72');
        localStorage.setItem('audio_bgm_volume', '0');
        const recording: SoundRun = { startedAt: 0, sounds: [] };
        window.qidahenRecording = recording;
        const connect = AudioNode.prototype.connect;
        const start = AudioBufferSourceNode.prototype.start;
        let output: MediaStreamAudioDestinationNode | undefined;
        AudioNode.prototype.connect = function (this: AudioNode, ...args: Parameters<AudioNode['connect']>) {
            const result = Reflect.apply(connect, this, args);
            const ctx = this.context;
            if (ctx instanceof AudioContext && (args[0] as unknown) === ctx.destination) {
                if (output?.context !== ctx) output = ctx.createMediaStreamDestination();
                Reflect.apply(connect, this, [output]);
            }
            return result;
        } as AudioNode['connect'];
        AudioBufferSourceNode.prototype.start = function (...args) {
            const duration = this.buffer?.duration ?? 0;
            if (duration > 0.01 && output && this.context === output.context) {
                if (!recording.finish) {
                    const chunks: Blob[] = [];
                    const recorder = new MediaRecorder(output.stream, { mimeType: 'audio/webm;codecs=opus' });
                    recorder.ondataavailable = (event) => chunks.push(event.data);
                    recording.finish = () =>
                        new Promise((resolve) => {
                            recorder.onstop = () => {
                                const reader = new FileReader();
                                reader.onload = () => resolve(String(reader.result).split(',')[1]);
                                reader.readAsDataURL(new Blob(chunks));
                            };
                            recorder.stop();
                        });
                    recording.startedAt = Date.now();
                    recorder.start();
                }
                const roll = document.querySelector<HTMLElement>('[data-battle-roll-state]')?.dataset;
                recording.sounds.push({
                    at: Date.now() - recording.startedAt,
                    duration,
                    phase: roll?.battleRollPhase,
                    state: roll?.battleRollState,
                });
            }
            return Reflect.apply(start, this, args);
        };
    });
}

export async function saveCampaignAudio(page: Page, testInfo: TestInfo, mode: 'opening' | 'tutorial' | 'campaign' = 'opening') {
    const result = await page.evaluate(async () => {
        const run = window.qidahenRecording;
        return {
            startedAt: run?.startedAt,
            endedAt: Date.now(),
            sounds: run?.sounds ?? [],
            webm: await run?.finish?.(),
        };
    });
    const { webm, ...timing } = result;
    writeFileSync(testInfo.outputPath('sfx-timing.json'), JSON.stringify(timing, null, 2));
    if (webm) writeFileSync(testInfo.outputPath('qidahen-sfx.webm'), Buffer.from(webm, 'base64'));
    expect(webm?.length, '录制真实主输出').toBeGreaterThan(1000);
    const hit = testInfo.annotations.find((entry) => entry.type === 'opening-infantry')?.description === 'hit';
    const phases = timing.sounds.filter((sound) => sound.phase);
    if(mode==='campaign'){
        expect(phases.some(p=>p.state==='rolling')).toBeTruthy();
        return;
    }
    if (mode === 'tutorial') {
        const events = phases.map((sound) => sound.phase + '-' + sound.state);
        expect(events).toContain('cavalry-rolling');
        expect(events).toContain('infantry-rolling');
        expect(new Set(events).size).toBe(events.length);
        return;
    }
    expect(phases.map((sound) => [sound.phase, sound.state])).toEqual([
        ['artillery', 'rolling'],
        ['artillery', 'damage'],
        ['infantry', 'rolling'],
        ...(hit ? [['infantry', 'damage']] : []),
    ]);
    expect(phases[1].duration).toBeCloseTo(3, 1);
    if (hit) expect(phases[3].duration).toBeCloseTo(0.533, 1);
}

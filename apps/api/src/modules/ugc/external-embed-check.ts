import { lookup } from 'node:dns/promises';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';

type Result = { status: 'unknown' | 'allowed' | 'blocked'; reason: string };
const unknown: Result = { status: 'unknown', reason: '' };

export function classifyFrameHeaders(xfo: string, csp: string): Result {
    const directives = csp.split(',').flatMap(policy => policy.split(';'))
        .map(part => part.trim()).filter(part => /^frame-ancestors(?:\s|$)/i.test(part));
    if (directives.length) {
        if (directives.some(part => /^frame-ancestors\s+'none'\s*$/i.test(part)))
            return { status: 'blocked', reason: '游戏网站的嵌入策略禁止嵌入，请前往原网站游玩。' };
        if (directives.every(part => /^frame-ancestors\s+\*\s*$/i.test(part)))
            return { status: 'allowed', reason: '' };
        return unknown;
    }
    if (/^(deny|sameorigin)$/i.test(xfo.trim()))
        return { status: 'blocked', reason: '游戏网站限制了嵌入，请前往原网站游玩。' };
    return xfo.trim() ? unknown : { status: 'allowed', reason: '' };
}

// 只连接公网 IPv4，连接时固定已核对的地址；每次重定向都重新核对。
export function publicV4(address: string): boolean {
    if (isIP(address) !== 4) return false;
    const [a, b, c] = address.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
        (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
        (a === 198 && (b === 18 || b === 19 || b === 51)) || (a === 203 && b === 0 && c === 113));
}

// 本机代理的 Fake-IP 不是真实目标，不能直接用于安全探测；从公共 DNS 获取并再次核验真实地址。
async function resolveFakeIp(hostname: string): Promise<string[]> {
    const url = new URL('https://cloudflare-dns.com/dns-query');
    url.searchParams.set('name', hostname);
    url.searchParams.set('type', 'A');
    return new Promise((resolve, reject) => {
        const req = httpsRequest(url, { headers: { accept: 'application/dns-json' } }, response => {
            let data = '';
            response.setEncoding('utf8');
            response.on('data', chunk => { data += chunk; if (data.length > 65_536) req.destroy(new Error('DNS response too large')); });
            response.on('end', () => {
                try {
                    if (response.statusCode !== 200) throw new Error('DNS request failed');
                    const answer = JSON.parse(data) as { Status?: number; Answer?: Array<{ type: number; data: string }> };
                    const ips = (answer.Answer ?? []).filter(item => item.type === 1).map(item => item.data);
                    if (answer.Status !== 0 || !ips.length || ips.some(ip => !publicV4(ip))) throw new Error('non-public address');
                    resolve(ips);
                } catch (error) { reject(error); }
            });
        });
        req.setTimeout(5000, () => req.destroy(new Error('DNS timeout')));
        req.on('error', reject);
        req.end();
    });
}

async function headers(url: URL): Promise<{ status: number; location?: string; xfo: string; csp: string }> {
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('invalid URL');
    const answers = (await lookup(url.hostname, { all: true, family: 4 })).map(item => item.address);
    const fakeIp = answers.some(address => /^198\.(18|19)\./.test(address));
    const addresses = fakeIp ? await resolveFakeIp(url.hostname) : answers;
    if (!addresses.length || addresses.some(address => !publicV4(address))) throw new Error('non-public address');
    return new Promise((resolve, reject) => {
        const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
        const req = send(url, { method: 'GET', family: 4, lookup: (_hostname, _options, callback) => callback(null, addresses[0], 4) }, response => {
            const result = { status: response.statusCode ?? 0, location: response.headers.location,
                xfo: String(response.headers['x-frame-options'] ?? ''), csp: String(response.headers['content-security-policy'] ?? '') };
            response.destroy();
            resolve(result);
        });
        req.setTimeout(5000, () => req.destroy(new Error('timeout')));
        req.on('error', reject);
        req.end();
    });
}

export async function checkExternalEmbed(value: string): Promise<Result> {
    try {
        let url = new URL(value);
        for (let i = 0; i < 5; i++) {
            const response = await headers(url);
            if (response.status >= 300 && response.status < 400 && response.location) {
                url = new URL(response.location, url);
                continue;
            }
            if (response.status < 200 || response.status >= 300) return unknown;
            return classifyFrameHeaders(response.xfo, response.csp);
        }
    } catch { return unknown; }
    return unknown;
}

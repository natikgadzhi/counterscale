import { isbot } from "isbot";

/**
 * Networks that host servers rather than people. VPN and privacy-relay networks
 * (Cloudflare, Fastly, Akamai, M247, Datacamp) are left out on purpose: real
 * visitors come through them.
 */
const HOSTING_ASNS = new Set([
    // Amazon
    14618, 16509,
    // Google
    15169, 396982,
    // Microsoft
    8075,
    // Meta
    32934,
    // Oracle
    31898,
    // Alibaba
    37963, 45102,
    // Tencent
    45090, 132203,
    // Huawei Cloud
    136907,
    // DigitalOcean
    14061, 62567,
    // Hetzner
    24940,
    // OVH
    16276,
    // Linode
    63949,
    // Vultr
    20473,
    // Contabo
    40021, 51167,
    // Scaleway
    12876,
    // Leaseweb
    28753, 60781,
    // Other hosting and scanners: ColoCrossing, FranTech, ServerMania, Censys, Driftnet
    36352,
    53667, 55286, 398324, 211298,
]);

export const BOT_SITE_SUFFIX = "-bots";

interface VisitorSignals {
    userAgent?: string;
    asn?: number;
    /** The browser reported that it is being driven by automation. */
    webdriver: boolean;
}

export function isBotVisit({
    userAgent,
    asn,
    webdriver,
}: VisitorSignals): boolean {
    if (webdriver || !userAgent || isbot(userAgent)) return true;
    return asn !== undefined && HOSTING_ASNS.has(asn);
}

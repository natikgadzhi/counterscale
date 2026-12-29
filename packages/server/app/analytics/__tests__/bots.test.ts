import type { AnalyticsEngineDataset } from "@cloudflare/workers-types";
import { describe, expect, test, vi } from "vitest";

import { isBotVisit } from "../bots";
import { collectRequestHandler } from "../collect";

const CHROME =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";
const COMCAST = 7922;
const AZURE = 8075;

describe("isBotVisit", () => {
    test.each([
        [
            "person on a home connection",
            { userAgent: CHROME, asn: COMCAST, webdriver: false },
            false,
        ],
        [
            "person with no network info",
            { userAgent: CHROME, webdriver: false },
            false,
        ],
        [
            "iCloud Private Relay (Cloudflare)",
            { userAgent: CHROME, asn: 13335, webdriver: false },
            false,
        ],
        [
            "browser in a datacenter",
            { userAgent: CHROME, asn: AZURE, webdriver: false },
            true,
        ],
        [
            "automated browser",
            { userAgent: CHROME, asn: COMCAST, webdriver: true },
            true,
        ],
        [
            "headless Chrome",
            {
                userAgent: CHROME.replace("Chrome/", "HeadlessChrome/"),
                asn: COMCAST,
                webdriver: false,
            },
            true,
        ],
        [
            "declared crawler",
            {
                userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1)",
                asn: COMCAST,
                webdriver: false,
            },
            true,
        ],
        ["missing user agent", { asn: COMCAST, webdriver: false }, true],
    ])("%s", (_name, signals, expected) => {
        expect(isBotVisit(signals)).toBe(expected);
    });
});

describe("collectRequestHandler", () => {
    function collect(query: string, cf: Record<string, unknown>) {
        const writeDataPoint = vi.fn();
        const response = collectRequestHandler(
            new Request(
                `https://example.com/collect?sid=blog&h=x&p=/&r=&ht=1${query}`,
                {
                    headers: { "user-agent": CHROME },
                },
            ),
            {
                WEB_COUNTER_AE: { writeDataPoint } as AnalyticsEngineDataset,
            } as Env,
            cf,
        );
        expect(response.status).toBe(200);
        return writeDataPoint.mock.calls[0][0];
    }

    test("keeps people under the site and records their network", () => {
        const point = collect("", { asn: COMCAST, asOrganization: "Comcast" });
        expect(point.indexes).toEqual(["blog"]);
        expect(point.blobs[7]).toBe("blog");
        expect(point.blobs[15]).toBe("Comcast");
    });

    test.each([
        ["datacenter", "", AZURE],
        ["webdriver", "&wd=1", COMCAST],
    ])("files %s visits under a separate site", (_name, query, asn) => {
        const point = collect(query, { asn });
        expect(point.indexes).toEqual(["blog-bots"]);
        expect(point.blobs[7]).toBe("blog-bots");
    });
});

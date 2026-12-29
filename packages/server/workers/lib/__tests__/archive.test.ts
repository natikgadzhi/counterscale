import { tableFromIPC } from "apache-arrow";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { archiveMissingDays } from "../arrow";

const NOW = new Date("2026-12-29T02:00:00Z");
const credentials = { accountId: "account", bearerToken: "token" };

function fakeBucket(keys: string[] = []) {
    const files = new Map<string, Uint8Array>(
        keys.map((key) => [key, new Uint8Array()]),
    );
    const bucket = {
        list: async ({ prefix, startAfter }: R2ListOptions) => ({
            objects: [...files.keys()]
                .filter((k) => k.startsWith(prefix!) && k > startAfter!)
                .map((key) => ({ key })),
        }),
        put: async (key: string, value: Uint8Array) => files.set(key, value),
    } as unknown as R2Bucket;
    return { bucket, files };
}

describe("archiveMissingDays", () => {
    const fetchMock = vi.fn();

    beforeEach(() => {
        fetchMock.mockReset().mockImplementation(async () =>
            Response.json({
                data: [
                    {
                        timestamp: "2026-10-01 10:00:00",
                        count: 2,
                        isVisitor: 1,
                        isBounce: 1,
                        siteId: "blog",
                        path: "/",
                    },
                ],
            }),
        );
        vi.stubGlobal("fetch", fetchMock);
        vi.spyOn(console, "log").mockImplementation(() => {});
    });
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    test("fills the oldest missing days first, a few per run", async () => {
        const { bucket, files } = fakeBucket();
        await archiveMissingDays(credentials, bucket, NOW);
        const first = [...files.keys()];
        expect(first).toHaveLength(10);
        expect(first[0]).toBe("analytics-2026-10-01.arrow");

        for (let i = 0; i < 9; i++) {
            await archiveMissingDays(credentials, bucket, NOW);
        }
        expect(files.size).toBe(89);
        expect([...files.keys()].at(-1)).toBe("analytics-2026-12-28.arrow");
    });

    test("queries exactly one full UTC day", async () => {
        await archiveMissingDays(credentials, fakeBucket().bucket, NOW);
        const sql = String(fetchMock.mock.calls[0][1].body);
        expect(sql).toContain("timestamp >= toDateTime('2026-10-01 00:00:00')");
        expect(sql).toContain("timestamp < toDateTime('2026-10-02 00:00:00')");
    });

    test("keeps the time and counts of each hit", async () => {
        const { bucket, files } = fakeBucket();
        await archiveMissingDays(credentials, bucket, NOW);
        const row = tableFromIPC(
            files.get("analytics-2026-10-01.arrow")!,
        ).toArray()[0];
        expect(String(row.date)).toBe("2026-10-01 10:00:00");
        expect(String(row.siteId)).toBe("blog");
        expect(Number(row.views)).toBe(2);
        expect(Number(row.visitors)).toBe(2);
    });

    test("saves nothing when a query fails", async () => {
        fetchMock.mockResolvedValue(new Response("", { status: 403 }));
        const { bucket, files } = fakeBucket();
        await expect(
            archiveMissingDays(credentials, bucket, NOW),
        ).rejects.toThrow("403");
        expect(files.size).toBe(0);
    });
});

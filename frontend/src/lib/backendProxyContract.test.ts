import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/backend/[...path]/route";

describe("BFF observability contract", () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
    });

    it("forwards and returns the same sanitized request ID on success and failures", () => {
        const routePath = resolve(process.cwd(), "src/app/api/backend/[...path]/route.ts");
        const source = readFileSync(routePath, "utf8");

        expect(source).toContain('headers.set("x-request-id", requestId)');
        expect(source).toContain('responseHeaders.set("x-request-id", requestId)');
        expect(source.match(/"X-Request-ID": requestId/g)).toHaveLength(2);
        expect(source).not.toContain("request.text(");
        expect(source).not.toContain("request.json(");
        expect(source.match(/maxRetries: 0/g)).toHaveLength(2);
        expect(source).not.toContain("x-chinverse-retry-attempt");
        expect(source).toContain('headers.get("content-encoding")');
        expect(source).toContain('name === "content-length" && hasDecodedTransferBody(upstream.headers)');
    });

    it("distinguishes a failed upstream connection from an HTTP 503 without logging request secrets", async () => {
        vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test/api/v1");
        vi.stubEnv("VERCEL_REGION", "iad1");
        const cause = Object.assign(new Error("internal connection details"), { code: "UND_ERR_CONNECT_TIMEOUT" });
        vi.stubGlobal("fetch", vi.fn()
            .mockRejectedValueOnce(new TypeError("fetch failed", { cause }))
            .mockResolvedValueOnce(new Response(null, { status: 503 })));
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const requestId = "1baf1a32-ae0c-46c9-85d8-70401fda24e7";
        const request = new NextRequest("https://preview.example.test/api/backend/health?token=private-url-token", {
            headers: { "x-request-id": requestId, authorization: "Bearer private-header-token" },
        });
        const params = { params: Promise.resolve({ path: ["health"] }) };
        const logContext = { requestId, method: "GET", upstreamHost: "api.example.test", region: "iad1", status: 503 };

        expect((await GET(request, params)).status).toBe(503);
        expect((await GET(request, params)).status).toBe(503);
        expect(warn.mock.calls).toEqual([
            ["Backend proxy transport failure", { ...logContext, code: "UND_ERR_CONNECT_TIMEOUT" }],
            ["Backend proxy upstream HTTP error", logContext],
        ]);
    });
});

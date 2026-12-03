import { beforeAll, describe, expect, it } from "vitest";

beforeAll(() => { process.env.CUSTOMER_PORTAL_SECRET = "test-secret"; });

describe("portal session token", () => {
  it("round-trips, rejects tampering and expiry", async () => {
    const { makeSessionToken, readSessionToken } = await import("@/lib/customer-portal-access-server");
    const p = { p: "11111111-1111-1111-1111-111111111111", v: 2, e: Date.now() + 60_000 };
    const tok = makeSessionToken(p);
    expect(readSessionToken(tok)).toEqual(p);
    const [body] = tok.split(".");
    const forged = Buffer.from(JSON.stringify({ ...p, p: "22222222-2222-2222-2222-222222222222" })).toString("base64url");
    expect(readSessionToken(`${forged}.${tok.split(".")[1]}`)).toBeNull();
    expect(readSessionToken(`${body}.xxx`)).toBeNull();
    expect(readSessionToken(makeSessionToken({ ...p, e: Date.now() - 1 }))).toBeNull();
    expect(readSessionToken("")).toBeNull();
  });
});

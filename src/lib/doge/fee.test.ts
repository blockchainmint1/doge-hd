import { describe, expect, it } from "vitest";
import { DEFAULT_FEE_PER_KB, parseFeePerKb } from "./tx";

describe("fee ceiling", () => {
  it("accepts rates up to 10 DOGE per kB", () => {
    expect(parseFeePerKb("0.5")).toBe(50_000_000);
    expect(parseFeePerKb("10")).toBe(1_000_000_000);
  });
  it("refuses anything above 10 DOGE per kB", () => {
    expect(() => parseFeePerKb("10.01")).toThrow(/too high/);
    expect(() => parseFeePerKb("100")).toThrow(/too high/);
  });
  it("falls back to the default when blank or invalid", () => {
    expect(parseFeePerKb("")).toBe(DEFAULT_FEE_PER_KB);
    expect(parseFeePerKb("abc")).toBe(DEFAULT_FEE_PER_KB);
  });
});

import { expect, it } from "vitest";
import { KeyError, KeyPool } from "../src/node-env/pool.js";

it("fails over: bad key disabled, quota key rests, good key used", async () => {
  const pool = new KeyPool(["bad", "quota", "good"]);
  const calls: string[] = [];
  const fn = async (k: string) => { calls.push(k); if (k === "bad") throw new KeyError(401, "x"); if (k === "quota") throw new KeyError(429, "x"); return k; };
  expect(await pool.use(fn)).toBe("good");
  expect(pool.alive).toBe(1);
  calls.length = 0;
  expect(await pool.use(fn)).toBe("good");
  expect(calls).toEqual(["good"]); // לא חוזרים למפתחות שנפסלו/נחים
});

it("non-key errors are not swallowed", async () => {
  const pool = new KeyPool(["a", "b"]);
  await expect(pool.use(async () => { throw new Error("network"); })).rejects.toThrow("network");
  expect(pool.alive).toBe(2);
});

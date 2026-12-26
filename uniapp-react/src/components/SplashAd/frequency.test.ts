import { afterEach, expect, it, vi } from "vitest";
import { splashConfig, splashPayload } from "../../../../shared/splash-ad/model";
import { splashFrequency } from "./frequency";

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    localStorage.clear();
});

it("旧配置默认五小时，保存后保留自定义间隔及零值", () => {
    expect(splashConfig({}).h5IntervalHours).toBe(5);
    for (const h5IntervalHours of [0, 8]) {
        const payload = splashPayload(splashConfig({ h5IntervalHours }));
        expect(splashConfig(JSON.stringify(payload)).h5IntervalHours).toBe(h5IntervalHours);
    }
});

it("从展示时开始计次，账号和游客互不影响，到期不再拦截", () => {
    vi.stubEnv("TARO_ENV", "h5");
    vi.useFakeTimers();
    const gate = splashFrequency(5, 42)!;
    expect(gate.blocked()).toBe(false);
    gate.record();
    vi.advanceTimersByTime(5 * 3600000 - 1);
    expect(splashFrequency(5, 42)?.blocked()).toBe(true);
    expect(splashFrequency(5, 43)?.blocked()).toBe(false);
    expect(splashFrequency(5)?.blocked()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(gate.blocked()).toBe(false);
});

it("零间隔及小程序不限制展示", () => {
    vi.stubEnv("TARO_ENV", "h5");
    expect(splashFrequency(0)).toBeUndefined();
    vi.stubEnv("TARO_ENV", "weapp");
    expect(splashFrequency(5)).toBeUndefined();
});

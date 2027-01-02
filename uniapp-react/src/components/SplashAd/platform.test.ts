import { afterEach, expect, it, vi } from "vitest";
import { splashConfig, splashPayload } from "../../../../shared/splash-ad/model";
import { splashEnabled } from "./platform";
import { splashFrequency } from "./frequency";

afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
});

it("keeps an Android-only selection through save and reload, including fallback images", () => {
    const config = splashConfig(JSON.stringify(splashPayload(splashConfig({
        state: 1, defaultImg: "fallback.jpg",
        platforms: { h5: false, android: true, ios: false, weapp: false }
    }))));
    vi.stubEnv("TARO_ENV", "h5");
    expect(splashEnabled(config)).toBe(false);
    expect(splashFrequency(5)).toBeDefined();
    vi.stubGlobal("H5ShellBridge", { getOsName: () => "android" });
    expect(splashEnabled(config)).toBe(true);
    expect(splashFrequency(5)).toBeUndefined();
    expect(splashEnabled({ ...config, state: 0 })).toBe(false);
    vi.stubGlobal("H5ShellBridge", { getOsName: () => "ios" });
    expect(splashEnabled(config)).toBe(false);
    vi.stubEnv("TARO_ENV", "weapp");
    expect(splashEnabled(config)).toBe(false);
    expect(splashEnabled({ ...config, platforms: { ...config.platforms, weapp: true } })).toBe(true);
});

it("preserves legacy targeting and accepts numeric switches", () => {
    expect(splashConfig({ state: 1 }).platforms).toEqual({ h5: true, android: true, ios: true, weapp: true });
    expect(splashConfig({ platforms: { h5: 0, android: 1 } }).platforms).toEqual({
        h5: false, android: true, ios: true, weapp: true
    });
});

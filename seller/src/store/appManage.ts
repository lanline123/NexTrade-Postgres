import { defineStore } from "pinia";
import { ref } from "vue";
import request from "@/utils/request";

export const useAppManageStore = defineStore("appManage", () => {
    const showUpdateAppPop = ref(false);
    const updateUrl = ref("");
    const osName = ref("");
    const showPermissionPop = ref(false);
    const permissionType = ref("");

    const setPermissionType = (value: string) => {
        permissionType.value = value;
    };
    const setShowPermissionPop = (value: boolean) => {
        showPermissionPop.value = value;
    };
    const setShowUpdateAppPop = (value: boolean) => {
        showUpdateAppPop.value = value;
    };
    const setUpdateUrl = (value: string) => {
        updateUrl.value = value;
    };

    // 仅 App 端 plus.runtime 分支，H5 不触发
    const getAppUpdateStatus = () =>
        new Promise((resolve, reject) => {
            uni.getSystemInfo({
                success: async (res: any) => {
                    osName.value = res.osName;
                    const appid = (globalThis as any).plus?.runtime?.appid;
                    if (!appid) {
                        reject(new Error("Application ID is unavailable"));
                        return;
                    }
                    (globalThis as any).plus.runtime.getProperty(appid, async (info: any) => {
                        try {
                            const data = await request({ url: "appVersion/getAppUpdate", method: "post", data: { type: res.osName, version: info.version } });
                            resolve(data);
                        } catch (err) {
                            reject(err);
                        }
                    });
                }
            });
        });

    return {
        showUpdateAppPop,
        updateUrl,
        osName,
        showPermissionPop,
        permissionType,
        setPermissionType,
        setShowPermissionPop,
        setShowUpdateAppPop,
        setUpdateUrl,
        getAppUpdateStatus
    };
});

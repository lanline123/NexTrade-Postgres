// 运费模版 edit <-> freight 页间传参桥
let bridgeData: any = null;
export const setFreightBridge = (data: any) => {
    bridgeData = data;
};
export const getFreightBridge = () => bridgeData;

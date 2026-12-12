import request from "@/utils/request";

// 客服会话 API（message 系用，全部 noSkipLogin）
const call = (options: any) => request({ prefix: "/im/", noSkipLogin: true, ...options });

export const getConversationList = (params: any) => call({ url: "conversation/conversation/list", method: "get", params });
export const getMessageList = (params: any) => call({ url: "conversation/message/list", method: "get", params });
export const sendMessage = (data: any) => call({ url: "conversation/message/send", method: "post", data });
export const setMessageRead = (data: any) => call({ url: "conversation/message/setRead", method: "post", data });
export const getWaitServantList = (params: any = {}) => call({ url: "conversation/conversation/waitServantList", method: "get", params });
export const getAiActiveList = (params: any = {}) => call({ url: "conversation/conversation/aiActiveList", method: "get", params });
export const aiTakeover = (data: any) => call({ url: "conversation/conversation/aiTakeover", method: "post", data });
export const transferConversation = (data: any) => call({ url: "conversation/conversation/transfer", method: "post", data });
export const getTransferList = (params: any = {}) => call({ url: "servant/servant/transferList", method: "get", params });
export const delConversation = (data: any) => call({ url: "conversation/conversation/del", method: "post", data });
export const getConversationDetail = (params: any) => call({ url: "conversation/conversation/detail", method: "get", params });
export const saveConversationRemark = (data: any) => call({ url: "conversation/conversation/saveRemark", method: "post", data });
export const getServantStatus = (params: any = {}) => call({ url: "servant/servant/getStatus", method: "get", params });
export const modifyServantStatus = (data: any) => call({ url: "servant/servant/modifyStatus", method: "post", data });
